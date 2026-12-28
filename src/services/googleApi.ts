// src/services/googleApi.ts
import { checkGoogleResponse } from './googleErrors.js';
import { validateUploadFile } from '../utils/fileValidation';

/**
 * Tạo sự kiện trên Google Calendar, có tùy chọn sinh link Google Meet.
 */
export async function createCalendarEvent(token, { title, description, date, startTime, endTime, createMeetLink, reminderMinutes = 0 }: any) {
  const startDateTime = new Date(`${date}T${startTime}:00+07:00`).toISOString();
  let endDateTime = '';
  if (endTime) {
    endDateTime = new Date(`${date}T${endTime}:00+07:00`).toISOString();
  } else {
    const end = new Date(`${date}T${startTime}:00+07:00`);
    end.setHours(end.getHours() + 1);
    endDateTime = end.toISOString();
  }

  if (new Date(endDateTime) <= new Date(startDateTime)) throw new Error('Giờ kết thúc phải sau giờ bắt đầu.');

  const event: Record<string, any> = {
    summary: title,
    description: description || '',
    start: { dateTime: startDateTime, timeZone: 'Asia/Ho_Chi_Minh' },
    end: { dateTime: endDateTime, timeZone: 'Asia/Ho_Chi_Minh' },
    reminders: reminderMinutes
      ? {
          useDefault: false,
          overrides: [
            { method: 'popup', minutes: reminderMinutes },
            { method: 'email', minutes: reminderMinutes },
          ],
        }
      : { useDefault: true },
  };

  if (createMeetLink) {
    event.conferenceData = {
      createRequest: {
        requestId: crypto.randomUUID(),
        conferenceSolutionKey: { type: 'hangoutsMeet' }
      }
    };
  }

  const response = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events?conferenceDataVersion=1', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(event)
  });

  await checkGoogleResponse(response, 'Lỗi khi tạo sự kiện Calendar');

  const data = await response.json();
  return {
    eventId: data.id,
    htmlLink: data.htmlLink,
    meetLink: data.hangoutLink || null,
  };
}

/**
 * Upload file lên Google Drive, tự động gom vào thư mục `folderName`.
 * - Kiểm tra định dạng whitelist và giới hạn dung lượng ≤ 25 MB trước khi đọc tệp (SEC-08).
 * - Khi `options.makePublic === true` (mặc định cho tài liệu công khai): bật quyền xem qua link (`type: 'anyone'`).
 * - Khi `options.makePublic === false` (tài liệu nội bộ): KHÔNG mở quyền công khai trên Drive; người tải tự chia sẻ theo email trong Drive (Mục 0.6).
 */
export async function uploadToDrive(
  token,
  file,
  folderName = '2X18_Reports',
  onWarning = console.warn,
  options: { makePublic?: boolean } = {}
) {
  const { makePublic = true } = options;

  const validation = validateUploadFile(file);
  if (!validation.ok) {
    throw new Error(validation.error || 'Tệp tải lên không hợp lệ.');
  }

  // 1. Tìm hoặc tạo thư mục trên Drive
  const folderId = await getOrCreateFolder(token, folderName);

  // 2. Upload file (multipart/related)
  const metadata: Record<string, any> = { name: file.name };
  if (folderId) metadata.parents = [folderId];

  const boundary = '-------314159265358979323846';
  const delimiter = '\r\n--' + boundary + '\r\n';
  const closeDelim = '\r\n--' + boundary + '--';

  const multipartRequestBody = new Blob([
    delimiter,
    'Content-Type: application/json; charset=UTF-8\r\n\r\n',
    JSON.stringify(metadata),
    delimiter,
    'Content-Type: ' + (file.type || 'application/octet-stream') + '\r\n\r\n',
    file,
    closeDelim,
  ], { type: 'multipart/related; boundary=' + boundary });

  const response = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${token}` },
    body: multipartRequestBody,
  });

  await checkGoogleResponse(response, 'Lỗi khi upload file lên Drive');

  const data = await response.json();
  const fileId = data.id;

  // 3. Chia sẻ quyền trên Drive theo đúng chế độ tài liệu
  if (makePublic) {
    try {
      const sharing = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}/permissions`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ role: 'reader', type: 'anyone' }),
      });
      await checkGoogleResponse(sharing, 'Chưa cấp được quyền chia sẻ tài liệu.');
    } catch {
      onWarning('File đã tải lên; chưa mở được quyền xem qua link. Hãy kiểm tra quyền chia sẻ trong Google Drive.');
    }
  } else {
    onWarning('Tài liệu nội bộ đã tải lên Drive ở chế độ RIÊNG TƯ (không bật chia sẻ công khai). Hãy cấp quyền trực tiếp theo email thành viên trong Google Drive.');
  }

  return data.webViewLink || `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/view`;
}

/**
 * Tìm thư mục theo tên, nếu không có thì tự tạo mới
 */
async function getOrCreateFolder(token, folderName) {
  const escapedName = folderName.replaceAll('\\', '\\\\').replaceAll("'", "\\'");
  const query = encodeURIComponent(`mimeType='application/vnd.google-apps.folder' and name='${escapedName}' and trashed=false`);
  const searchRes = await fetch(`https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name)`, { headers: { Authorization: `Bearer ${token}` } });
  await checkGoogleResponse(searchRes, 'Không tìm được thư mục Drive.');
  const searchData = await searchRes.json();
  if (searchData.files?.length) return searchData.files[0].id;
  const createRes = await fetch('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: folderName, mimeType: 'application/vnd.google-apps.folder' }),
  });
  await checkGoogleResponse(createRes, 'Không tạo được thư mục Drive.');
  return (await createRes.json()).id;
}
