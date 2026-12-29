// src/services/aiService.ts
import { subjectDatabase } from '../data';
import { calcGpaStats, calcGradeResult } from '../utils/gradeUtils';
import { computeDegreeAudit, computeGraduationStanding, computeImprovementROI, computeSubjectDifficultyMatrix } from '../utils/gradeAnalytics';
import { daysDiffLocal } from '../utils/stringUtils';
import { auth } from '../firebase';
import { createClassificationCache, validateTopics } from './reportClassification.js';

/**
 * Phân loại ý định người dùng (Intent Classifier) để định tuyến mô hình kép:
 * - deepseek-chat: Tác vụ tổng hợp, tiến độ, học bổng, lập lịch, chat thông thường (Tốc độ cao).
 * - deepseek-reasoner: Toán lý vi tích phân (Boas), điện từ (Griffiths), bán dẫn (Sze), công nghệ phòng sạch, phân tích lỗi màng mỏng, giải phẫu bài báo (Chuỗi suy luận sâu CoT).
 */
export function classifyIntent(userMessage, preferredModel = 'auto') {
  if (preferredModel === 'deepseek-reasoner' || preferredModel === 'deepseek-chat') {
    return preferredModel;
  }

  const proKeywords = [
    'toán lý', 'pde', 'đạo hàm riêng', 'tích phân', 'laplace', 'fourier', 'thặng dư', 'residue', 'boas',
    'điện từ', 'maxwell', 'griffiths', 'điều kiện biên', 'thế vector', 'skin depth',
    'xác suất', 'thống kê', 'montgomery', 'kiểm định', 'anova', 'doe', 'spc', 'c_pk',
    'bán dẫn', 'sze', 'vùng năng lượng', 'bandgap', 'fermi', 'schottky', 'ohmic', 'mosfet', 'hemt',
    'i_on', 'i_off', 'g_m', 'v_br', 'c-v', 'd_it',
    'phòng sạch', 'cleanroom', 'sputtering', 'phún xạ', 'ald', '4-point probe', 'điện trở mặt',
    'màng mỏng', 'lỗi màng', 'chân không nền', 'recipe', 'lắng đọng', 'piranha', 'hf',
    'giải phẫu bài báo', 'paper', 'ieee', 'blueprint', 'tsri', 'bắt lỗi', 'vết gãy', 'first principles'
  ];

  const lower = (userMessage || '').toLowerCase();
  const isPro = proKeywords.some(kw => lower.includes(kw));

  return isPro ? 'deepseek-reasoner' : 'deepseek-chat';
}

/**
 * Gọi DeepSeek thông qua Vercel Proxy với `taskType` (server tự dựng systemPrompt & kiểm tra vai trò).
 * Hỗ trợ SSE Streaming từng chữ (stream: true) + AbortController.
 */
export async function callAI(taskType, userPrompt, options: Record<string, any> = {}) {
  const {
    temperature,
    history = [],
    contextData,
    model = 'deepseek-chat',
    stream = false,
    signal,
    onStreamUpdate,
  } = options;

  return await callDeepSeekProxy(taskType, userPrompt, {
    temperature,
    contextData,
    history: history
      .slice(-12)
      .map(message => ({
        role: message.role === 'user' ? 'user' : 'assistant',
        text: String(message.text || message.content || '').slice(0, 12000),
      })),
    model,
    stream: Boolean(stream && taskType === 'chat'),
    signal,
    onStreamUpdate,
  });
}

async function callDeepSeekProxy(
  taskType,
  userPrompt,
  { temperature, contextData, history, model, stream = false, signal, onStreamUpdate }
) {
  const user = auth.currentUser;
  if (!user) throw new Error('Vui lòng đăng nhập để sử dụng AI.');
  const token = await user.getIdToken();

  const timeoutController = new AbortController();
  const timeoutId = setTimeout(() => timeoutController.abort(new DOMException('Timeout', 'TimeoutError')), 65000);
  const onExternalAbort = () => timeoutController.abort(signal?.reason || new DOMException('Aborted', 'AbortError'));
  if (signal) {
    if (signal.aborted) {
      clearTimeout(timeoutId);
      throw new DOMException('Đã dừng tạo câu trả lời.', 'AbortError');
    }
    signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  let res;
  try {
    const requestPayload: Record<string, any> = {
      taskType,
      userPrompt,
      history,
      model,
      stream,
    };
    if (temperature !== undefined) requestPayload.temperature = temperature;
    if (contextData !== undefined) requestPayload.contextData = contextData;

    res = await fetch('/api/ai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      signal: timeoutController.signal,
      body: JSON.stringify(requestPayload),
    });
  } catch (error) {
    clearTimeout(timeoutId);
    signal?.removeEventListener('abort', onExternalAbort);
    if (signal?.aborted || error?.name === 'AbortError') {
      throw new DOMException('Đã dừng tạo câu trả lời.', 'AbortError');
    }
    if (error?.name === 'TimeoutError') {
      throw new Error('DeepSeek phản hồi quá thời gian chờ. Vui lòng bấm Thử lại.');
    }
    throw new Error('Không kết nối được dịch vụ AI. Vui lòng kiểm tra mạng và thử lại.');
  }

  const contentType = res.headers?.get?.('content-type') || '';

  if (stream && res.ok && contentType.includes('text/event-stream') && res.body) {
    let text = '';
    let reasoning = '';
    let modelUsed = model;
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    const handleSseLine = line => {
      const trimmed = line.trim();
      if (!trimmed || !trimmed.startsWith('data:')) return;
      const payloadStr = trimmed.slice(5).trim();
      if (payloadStr === '[DONE]') return;
      try {
        const evt = JSON.parse(payloadStr);
        if (evt.type === 'meta' && evt.modelUsed) {
          modelUsed = evt.modelUsed;
        } else if (evt.type === 'reasoning' && typeof evt.reasoning === 'string') {
          reasoning += evt.reasoning;
          onStreamUpdate?.({ text, reasoning, modelUsed });
        } else if (evt.type === 'delta' && typeof evt.text === 'string') {
          text += evt.text;
          onStreamUpdate?.({ text, reasoning, modelUsed });
        } else if (evt.type === 'truncated' && typeof evt.warning === 'string') {
          text += evt.warning;
          onStreamUpdate?.({ text, reasoning, modelUsed });
        } else if (evt.type === 'error' && evt.error) {
          throw new Error(evt.error);
        }
      } catch (e) {
        if (e instanceof Error && e.message && !e.message.includes('JSON')) {
          throw e;
        }
      }
    };

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        for (const line of lines) handleSseLine(line);
      }
      if (buffer.trim()) handleSseLine(buffer);
    } catch (error) {
      if (signal?.aborted || error?.name === 'AbortError') {
        throw new DOMException('Đã dừng tạo câu trả lời.', 'AbortError');
      }
      throw error;
    } finally {
      clearTimeout(timeoutId);
      signal?.removeEventListener('abort', onExternalAbort);
    }

    if (!text.trim()) {
      throw new Error('Mô hình trả về nội dung trống. Vui lòng bấm Thử lại.');
    }
    return { text, reasoning, modelUsed };
  }

  clearTimeout(timeoutId);
  signal?.removeEventListener('abort', onExternalAbort);

  const data = await res.json().catch(() => null);
  if (!data) throw new Error('Máy chủ AI chưa sẵn sàng. Cần chạy API /api/ai cùng ứng dụng.');
  if (!res.ok) throw new Error(data.error || 'Không thể xử lý yêu cầu AI.');
  if (typeof data.text !== 'string' || !data.text.trim()) throw new Error('DeepSeek trả về nội dung trống.');
  onStreamUpdate?.({ text: data.text, reasoning: data.reasoning || '', modelUsed: data.modelUsed || model });
  return { text: data.text, reasoning: data.reasoning || '', modelUsed: data.modelUsed || model };
}

// ── Safe JSON parse helper ─────────────────────────────────────────────────
export function safeJson(input, fallback) {
  const text = typeof input === 'object' && input !== null ? (input.text || '') : input;
  if (!text) return fallback;
  try {
    return JSON.parse(text);
  } catch {
    try {
      const match = text.match(/[{[]([\s\S]*)[}\]]/);
      if (match) return JSON.parse(match[0]);
    } catch {
      console.warn('[safeJson] AI response is not valid JSON.');
    }
    return fallback;
  }
}

// ── Helper: Tính số ngày chênh lệch với deadline ────────────────────────────
export function daysDiff(deadline) {
  return daysDiffLocal(deadline);
}

// ── Helper: Tính ngược điểm thi Cuối Kỳ cần đạt (LOG-21) ───────────────────
export function calcRequiredFinalExamGrade(cc, gk, targetHe10) {
  if (
    cc === undefined || cc === null || String(cc).trim() === '' ||
    gk === undefined || gk === null || String(gk).trim() === '' ||
    targetHe10 === undefined || targetHe10 === null || String(targetHe10).trim() === ''
  ) return null;
  const ccNum = Number(cc);
  const gkNum = Number(gk);
  const targetNum = Number(targetHe10);
  if (!Number.isFinite(ccNum) || !Number.isFinite(gkNum) || !Number.isFinite(targetNum)) return null;
  const currentPart = ccNum * 0.2 + gkNum * 0.2;
  const required = (targetNum - currentPart) / 0.6;
  return parseFloat(required.toFixed(1));
}

// ── Helper: Định dạng Bảng điểm & Học lực Cá nhân cho AI ───────────────────
function formatMemberGrades(detailedGrades, rawGrades, smeMap = {}) {
  const gpaStats = rawGrades ? calcGpaStats(rawGrades) : null;

  let report = `=== TỔNG QUAN HỌC TẬP CÁ NHÂN ===\n`;
  if (gpaStats) {
    report += `- CPA hiện tại: ${gpaStats.cpa}/4.0 (Tích lũy ${gpaStats.credits} tín chỉ)\n`;
    report += `- Môn đã hoàn thành: ${gpaStats.done} môn | Môn đang học: ${gpaStats.learning} môn\n`;
    if (gpaStats.failed && gpaStats.failed.length > 0) {
      report += `- ⚠️ CẢNH BÁO MÔN TRƯỢT (F): ${gpaStats.failed.map(f => `${f.name} (${f.code})`).join(', ')}\n`;
    }
  }

  report += `\n=== CHI TIẾT CÁC MÔN HỌC ===\n`;
  if (!detailedGrades || detailedGrades.length === 0) {
    report += `(Chưa có dữ liệu điểm môn học)\n`;
    return report;
  }

  detailedGrades
    .filter(g => g.status !== 'Chưa học' && g.status !== 'Chưa rõ' && g.status !== 'Không học')
    .forEach(g => {
      const sme = smeMap[g.subjectId] || smeMap[g.code] || 'Chưa phân công';
      if (g.status === 'Đang học') {
        report += `• [ĐANG HỌC] ${g.subjectName} (${g.code}) - ${g.credits} TC | SME phụ trách: ${sme}\n`;
        const hasCC = g.cc !== undefined && g.cc !== null && String(g.cc).trim() !== '' && Number.isFinite(Number(g.cc));
        const hasGK = g.gk !== undefined && g.gk !== null && String(g.gk).trim() !== '' && Number.isFinite(Number(g.gk));
        if (hasCC || hasGK) {
          report += `   Điểm hiện có: CC=${hasCC ? g.cc : '?'}, GK=${hasGK ? g.gk : '?'}\n`;
          if (hasCC && hasGK) {
            const needD = calcRequiredFinalExamGrade(g.cc, g.gk, 4.0);
            const needB = calcRequiredFinalExamGrade(g.cc, g.gk, 7.0);
            const needBPlus = calcRequiredFinalExamGrade(g.cc, g.gk, 8.0);
            const needA = calcRequiredFinalExamGrade(g.cc, g.gk, 8.5);
            report += `   🎯 MỤC TIÊU THI CUỐI KỲ CẦN ĐẠT:\n`;
            report += `      - Qua môn (D / 4.0): Cần thi CK ≥ ${needD <= 0 ? '0' : needD > 10 ? 'Không khả thi' : needD}\n`;
            report += `      - Điểm Khá (B / 7.0): Cần thi CK ≥ ${needB <= 0 ? '0' : needB > 10 ? 'Không khả thi' : needB}\n`;
            report += `      - Điểm Khá Giỏi (B+ / 8.0): Cần thi CK ≥ ${needBPlus <= 0 ? '0' : needBPlus > 10 ? 'Không khả thi' : needBPlus}\n`;
            report += `      - Điểm Giỏi (A / 8.5): Cần thi CK ≥ ${needA <= 0 ? '0' : needA > 10 ? 'Không khả thi' : needA}\n`;
          }
        } else {
          report += `   (Chưa có điểm thành phần CC/GK)\n`;
        }
      } else if (g.status === 'Đã học' || g.status === 'Đạt' || g.status === 'Được miễn') {
        const res = calcGradeResult(g);
        const chu = res.chu !== '—' ? res.chu : (g.status === 'Đạt' || g.status === 'Được miễn' ? 'Đạt' : '—');
        const fmtS = v => (v !== undefined && v !== null && String(v).trim() !== '' ? v : '—');
        report += `• [ĐÃ HOÀN THÀNH] ${g.subjectName} (${g.code}) - ${g.credits} TC: CC=${fmtS(g.cc)}, GK=${fmtS(g.gk)}, CK=${fmtS(g.ck)} => Hệ 10: ${res.he10} | Chữ: ${chu} | Hệ 4: ${res.he4}\n`;
      }
    });

  return report;
}

// ── Helper: Định dạng Task Cá nhân cho AI ───────────────────────────────────
function formatMemberTasks(myTasks) {
  if (!myTasks || myTasks.length === 0) return `(Hiện tại không có task nào được giao)`;

  const overdue = [];
  const urgent = [];
  const upcoming = [];
  const done = [];

  myTasks.forEach(t => {
    if (t.done) {
      done.push(t);
    } else {
      const diff = daysDiff(t.deadline);
      if (diff < 0) {
        overdue.push({ ...t, diff: Math.abs(diff) });
      } else if (diff <= 3) {
        urgent.push({ ...t, diff });
      } else {
        upcoming.push({ ...t, diff });
      }
    }
  });

  let report = `=== TÌNH TRẠNG CÔNG VIỆC CÁ NHÂN ===\n`;
  report += `- Tổng số task: ${myTasks.length} (Đã xong: ${done.length}, Đang chờ: ${overdue.length + urgent.length + upcoming.length})\n`;

  if (overdue.length > 0) {
    report += `🔴 TASK QUÁ HẠN (CẦN XỬ LÝ GẤP):\n`;
    overdue.forEach(t => {
      report += `   • "${t.task}" (Mã: ${t.code || 'N/A'}) — Đã trễ ${t.diff} ngày (Hạn: ${t.deadline})\n`;
    });
  }

  if (urgent.length > 0) {
    report += `🟡 TASK ĐẾN HẠN HÔM NAY / SẮP TỚI (1-3 ngày):\n`;
    urgent.forEach(t => {
      report += `   • "${t.task}" (Mã: ${t.code || 'N/A'}) — ${t.diff === 0 ? 'HẠN CHÓT HÔM NAY' : `Còn ${t.diff} ngày`} (Hạn: ${t.deadline})\n`;
    });
  }

  if (upcoming.length > 0) {
    report += `🔵 TASK TIẾP THEO:\n`;
    upcoming.slice(0, 5).forEach(t => {
      report += `   • "${t.task}" (Mã: ${t.code || 'N/A'}) — Còn ${t.diff} ngày (Hạn: ${t.deadline})\n`;
    });
  }

  return report;
}

// ── Helper: Định dạng Báo cáo Toàn Nhóm cho Core ────────────────────────────
function formatCoreGroupReport(data) {
  const { members = [], allGrades = {}, allTasks = [], contributions = {}, smeMap = {}, reports = [] } = data;

  let res = `=== BÁO CÁO CHIẾN LƯỢC TOÀN ĐOÀN 2X18 (CORE LEVEL) ===\n`;
  res += `- Quy mô nhân sự: ${members.length} thành viên đang hoạt động.\n\n`;

  res += `1. TỔNG QUAN HỌC LỰC & CPA TOÀN NHÓM:\n`;
  const memberAcademicList = [];
  const riskMembers = [];
  const honorMembers = [];
  const subjectStruggles = {};

  members.forEach(m => {
    const userGrades = allGrades[m.id] || {};
    const stats = calcGpaStats(userGrades);
    const cpaNum = parseFloat(stats.cpa);

    memberAcademicList.push({
      id: m.id,
      name: m.fullName,
      mssv: m.mssv,
      role: m.role,
      cpa: stats.cpa,
      cpaNum: isNaN(cpaNum) ? 0 : cpaNum,
      credits: stats.credits,
      learning: stats.learning,
      failed: stats.failed || []
    });

    if (!isNaN(cpaNum) && cpaNum >= 3.2) {
      honorMembers.push(`${m.fullName} (CPA: ${stats.cpa})`);
    }
    if ((!isNaN(cpaNum) && cpaNum < 2.5 && cpaNum > 0) || (stats.failed && stats.failed.length > 0)) {
      riskMembers.push({
        name: m.fullName,
        cpa: stats.cpa,
        failed: (stats.failed || []).map(f => f.code)
      });
    }

    (Object.entries(userGrades) as Array<[string, any]>).forEach(([subId, g]) => {
      if (g?.status === 'Đã học') {
        const h10 = parseFloat(calcGradeResult(g).he10);
        if (!Number.isNaN(h10) && h10 < 5.5) {
          const sub = subjectDatabase.find(s => s.id === subId);
          const subName = sub ? `${sub.name} (${sub.code})` : subId;
          subjectStruggles[subName] = (subjectStruggles[subName] || 0) + 1;
        }
      }
    });
  });

  memberAcademicList.sort((a, b) => b.cpaNum - a.cpaNum);

  res += `- Danh sách CPA thành viên:\n`;
  memberAcademicList.forEach((m, idx) => {
    res += `  ${idx + 1}. ${m.name} (${m.mssv || 'N/A'} - ${m.role}): CPA ${m.cpa} (${m.credits} TC tích lũy, ${m.learning} môn đang học)${m.failed.length ? ` [CẢNH BÁO F: ${m.failed.map(f => f.code).join(',')}]` : ''}\n`;
  });

  if (honorMembers.length > 0) {
    res += `- 🌟 Thành viên học lực xuất sắc (CPA ≥ 3.2): ${honorMembers.join(', ')}\n`;
  }

  if (riskMembers.length > 0) {
    res += `- ⚠️ THÀNH VIÊN CẦN ĐẶC BIỆT CHÚ Ý HỌC TẬP (CPA < 2.5 hoặc nợ môn):\n`;
    riskMembers.forEach(r => {
      res += `   • ${r.name}: CPA ${r.cpa}${r.failed.length ? ` | Môn trượt nợ: ${r.failed.join(', ')}` : ''}\n`;
    });
  }

  const hardSubjects = (Object.entries(subjectStruggles) as Array<[string, number]>).filter(([, count]) => count >= 2);
  if (hardSubjects.length > 0) {
    res += `- 📚 CÁC MÔN "TỬ THẦN" CÓ NHIỀU BẠN BỊ ĐIỂM THẤP (D/F):\n`;
    hardSubjects.forEach(([name, count]) => {
      res += `   • ${name}: ${count} bạn gặp khó khăn\n`;
    });
  }

  res += `\n2. TÌNH TRẠNG CÔNG VIỆC & TASK TOÀN NHÓM:\n`;
  const doneTasks = allTasks.filter(t => t.done);
  const pendingTasks = allTasks.filter(t => !t.done);
  res += `- Tổng số task dự án: ${allTasks.length} (Hoàn thành: ${doneTasks.length}, Đang thực hiện: ${pendingTasks.length})\n`;

  const memberTaskCount = {};
  const memberOverdueCount = {};
  const globalOverdue = [];

  allTasks.forEach(t => {
    const assignees = t.assignees && t.assignees.length > 0 ? t.assignees : (t.userId ? [t.userId] : []);
    const diff = daysDiff(t.deadline);
    const isLate = !t.done && diff < 0;

    assignees.forEach(uid => {
      if (!t.done) {
        memberTaskCount[uid] = (memberTaskCount[uid] || 0) + 1;
        if (isLate) {
          memberOverdueCount[uid] = (memberOverdueCount[uid] || 0) + 1;
        }
      }
    });

    if (isLate) {
      const assigneeNames = assignees.map(uid => members.find(m => m.id === uid)?.fullName || 'Chưa gán').join(', ');
      globalOverdue.push(`"${t.task}" (Hạn: ${t.deadline}, Trễ: ${Math.abs(diff)}d, Giao cho: ${assigneeNames})`);
    }
  });

  if (globalOverdue.length > 0) {
    res += `- 🔴 TASK QUÁ HẠN TOÀN NHÓM (${globalOverdue.length} task):\n`;
    globalOverdue.slice(0, 8).forEach(o => res += `   • ${o}\n`);
  } else {
    res += `- 🟢 Hiện tại không có task nào bị quá hạn.\n`;
  }

  res += `- Phân bổ khối lượng task chưa hoàn thành theo thành viên:\n`;
  members.forEach(m => {
    const activeCnt = memberTaskCount[m.id] || 0;
    const lateCnt = memberOverdueCount[m.id] || 0;
    res += `   • ${m.fullName}: ${activeCnt} task đang làm${lateCnt > 0 ? ` (⚠️ ${lateCnt} task trễ)` : ''}\n`;
  });

  res += `\n3. BẢNG PHÂN CÔNG SME (CHỦ TRÌ MÔN HỌC):\n`;
  const smeList = Object.entries(smeMap);
  if (smeList.length > 0) {
    smeList.forEach(([subId, smeName]) => {
      const sub = subjectDatabase.find(s => s.id === subId);
      res += `   • ${sub ? sub.name : subId}: ${smeName}\n`;
    });
  } else {
    res += `(Chưa cấu hình SME môn học)\n`;
  }

  res += `\n4. ĐÓNG GÓP & BÁO CÁO:\n`;
  const topContributions = (Object.entries(contributions) as Array<[string, any]>)
    .map(([uid, pts]) => ({ name: members.find(m => m.id === uid)?.fullName || 'Ẩn danh', pts: Number(pts) || 0 }))
    .sort((a, b) => b.pts - a.pts)
    .slice(0, 5);
  res += `- Top điểm cống hiến: ${topContributions.map(c => `${c.name} (${c.pts}đ)`).join(', ')}\n`;
  const pendingReports = reports.filter(r => r.status === 'pending');
  res += `- Báo cáo: ${reports.length} báo cáo (Đang chờ duyệt: ${pendingReports.length})\n`;

  return res;
}

// ── HÀM CHÍNH: Chat Với AI (taskType: 'chat', server xây dựng systemPrompt theo role) ──
export async function chatWithAI(
  userMessage,
  context,
  history = [],
  preferredModel = 'auto',
  streamOptions: {
    stream?: boolean;
    signal?: AbortSignal;
    onStreamUpdate?: (partial: { text: string; reasoning: string; modelUsed: string }) => void;
  } = {}
) {
  const {
    isCore,
    currentUser,
    rawGrades,
    myTasks,
    smeMap,
    points = 0,
  } = context;
  const myGradesEnriched = context.myGradesEnriched || context.detailedGrades || [];
  const userName = currentUser?.fullName || 'bạn';
  const selectedModel = classifyIntent(userMessage, preferredModel);
  const isReasoning = selectedModel === 'deepseek-reasoner';

  const personalGradesText = formatMemberGrades(myGradesEnriched, rawGrades, smeMap);
  const personalTasksText = formatMemberTasks(myTasks);
  const auditInfo = rawGrades ? computeDegreeAudit(rawGrades) : null;
  const gpaInfo = rawGrades ? calcGpaStats(rawGrades) : null;
  const standingInfo = gpaInfo ? computeGraduationStanding(gpaInfo.cpa, gpaInfo.retakeCredits) : null;
  const topRoi = rawGrades ? computeImprovementROI(rawGrades, 4.0, 3) : [];
  const personalSummary = [
    `- Họ tên: ${userName} | MSSV: ${context.mssv || currentUser?.mssv || 'N/A'}`,
    `- Điểm cống hiến: ${points} điểm`,
    standingInfo
      ? `- Xếp loại dự kiến (QĐ 3626): ${standingInfo.finalRank} | Học lại: ${standingInfo.retakeCredits} TC (${standingInfo.retakePct}%${standingInfo.demotedByRetake ? ' — VƯỢT NGƯỠNG 5% HẠ BẬC' : ''})`
      : '',
    auditInfo
      ? `- Khối tự chọn còn thiếu: ${auditInfo.electives.filter(e => !e.complete).map(e => `${e.label} (thiếu ${e.missing} TC)`).join(', ') || 'Đã đủ tất cả khối tự chọn'}`
      : '',
    topRoi.length > 0
      ? `- Top môn cải thiện nâng CPA mạnh nhất: ${topRoi.map(r => `${r.code} (${r.currentLetter}→A+: +${r.deltaCpa.toFixed(2)} CPA)`).join(', ')}`
      : '',
    '',
    personalGradesText,
    personalTasksText,
  ].filter(Boolean).join('\n');

  const contextData: Record<string, any> = {
    userName,
    mssv: context.mssv || currentUser?.mssv || 'N/A',
    personalSummary,
  };
  if (isCore) {
    contextData.groupSummary = formatCoreGroupReport(context);
  }

  const aiResult = await callAI('chat', userMessage, {
    temperature: isReasoning ? undefined : 0.45,
    history,
    contextData,
    model: selectedModel,
    stream: Boolean(streamOptions.stream),
    signal: streamOptions.signal,
    onStreamUpdate: streamOptions.onStreamUpdate,
  });

  return {
    text: aiResult.text || '',
    reasoning: aiResult.reasoning || '',
    modelUsed: aiResult.modelUsed || selectedModel,
  };
}

// ── suggestTaskAssignment (Core only — enforced on server via taskType: 'assign_task') ──
export async function suggestTaskAssignment(taskDescription, members, existingTasks, smeMap = {}) {
  const memberInfo = members.map(m => {
    const memberTasks = existingTasks.filter(t => (t.userId === m.id || t.assignees?.includes(m.id)) && !t.done);
    const overdueTasks = memberTasks.filter(t => daysDiff(t.deadline) < 0);
    const smeSubjects = Object.entries(smeMap).filter(([, owner]) => owner === m.id || owner === m.fullName).map(([subId]) => subId);

    return {
      id: m.id,
      name: m.fullName || 'N/A',
      role: m.role || 'member',
      currentTasksCount: memberTasks.length,
      overdueTasksCount: overdueTasks.length,
      smeSubjects: smeSubjects.join(', ') || 'Không',
      currentTasksList: memberTasks.map(t => t.task).slice(0, 3).join(', ') || 'Không có',
    };
  });

  const user = `NHIỆM VỤ MỚI: "${taskDescription}"
TÌNH TRẠNG NHÂN SỰ VÀ KHỐI LƯỢNG:
${memberInfo.map((m, i) => `${i + 1}. ${m.name} (Role: ${m.role}) — ${m.currentTasksCount} task (${m.overdueTasksCount} task trễ). SME: ${m.smeSubjects}. Task gần đây: [${m.currentTasksList}]`).join('\n')}`;

  try {
    const res = await callAI('assign_task', user, { temperature: 0.4, model: 'deepseek-chat' });
    return safeJson(res, { suggestedAssignee: '', reason: 'Không thể phân tích.', subtasks: [], estimatedDays: 0, priority: 'medium' });
  } catch (err) {
    console.error('[suggestTaskAssignment]', err);
    throw err;
  }
}

// ── reviewReport (Core only — enforced on server via taskType: 'review_report') ──
export async function reviewReport(reportContent, authorName) {
  const user = `BÁO CÁO CỦA: ${authorName}\nNỘI DUNG: "${reportContent}"`;
  const response = await callAI('review_report', user, { temperature: 0.2, model: 'deepseek-chat' });
  const parsed = safeJson(response, null);
  if (!parsed || !Array.isArray(parsed.summary) || typeof parsed.feedback !== 'string') {
    throw new Error('DeepSeek trả về nhận xét không hợp lệ.');
  }
  return { ...parsed, summary: parsed.summary.filter(item => typeof item === 'string').slice(0, 8) };
}

// ── analyzeEarlyWarning (Core only — enforced on server via taskType: 'early_warning') ──
export async function analyzeEarlyWarning(members, tasks, allGrades = {}) {
  const memberStats = members.map(m => {
    const memberTasks = tasks.filter(t => t.userId === m.id || t.assignees?.includes(m.id));
    const doneTasks = memberTasks.filter(t => t.done).length;
    const overdueTasks = memberTasks.filter(t => !t.done && daysDiff(t.deadline) < 0).length;

    const userGrades = allGrades[m.id] || {};
    const stats = calcGpaStats(userGrades);
    const standing = computeGraduationStanding(stats.cpa, stats.retakeCredits);
    const semVals = Object.entries(stats.semGPA)
      .sort(([a], [b]) => Number(a) - Number(b))
      .map(([, v]) => parseFloat(v))
      .filter(n => !Number.isNaN(n));
    const gpaDeltaLastSem = semVals.length >= 2
      ? Number((semVals[semVals.length - 1] - semVals[semVals.length - 2]).toFixed(2))
      : null;

    return {
      name: m.fullName,
      role: m.role,
      cpa: stats.cpa,
      cpa10: stats.cpa10,
      standing: standing.finalRank,
      retakeCreditsPct: standing.retakePct,
      demotedByRetake: standing.demotedByRetake,
      gpaDeltaLastSem,
      failedCoursesCount: (stats.failed || []).length,
      activeTasks: memberTasks.length - doneTasks,
      overdueTasks,
    };
  });

  const hardestSubjects = computeSubjectDifficultyMatrix(allGrades, members)
    .filter(s => s.completedCount >= 2)
    .sort((a, b) => a.avgHe10 - b.avgHe10)
    .slice(0, 5)
    .map(s => ({ code: s.code, name: s.name, avgHe10: s.avgHe10, failRate: s.failRate }));

  const user = `DỮ LIỆU ĐỘI NGŨ:\n${JSON.stringify({ members: memberStats, hardestSubjects }, null, 2)}`;
  const res = await callAI('early_warning', user, { temperature: 0.4, model: 'deepseek-chat' });
  return safeJson(res, { warnings: [], overallHealth: 'good', suggestion: 'Không có cảnh báo bất thường.' });
}

// Classify metadata supplied by the user; never pretend to read linked PDFs/Drive files.
const cachedClassification = createClassificationCache(async (title, description) => {
  const response = await callAI(
    'classify_report',
    JSON.stringify({ title, description }),
    { temperature: 0.1, model: 'deepseek-chat' }
  );
  return safeJson(response, null);
});
export async function classifyReport(title, description = '') {
  if (!auth.currentUser) throw new Error('Vui lòng đăng nhập để sử dụng AI.');
  return cachedClassification(auth.currentUser.uid, title, description);
}

export async function groupReportsByTopic(reports = []) {
  if (!reports.length) return { topics: [] };
  if (reports.length > 100) throw new Error('Hãy lọc tối đa 100 tài liệu để gom nhóm mỗi lần.');
  const response = await callAI(
    'group_topics',
    JSON.stringify(reports.map(r => ({ id: r.id, title: r.title, type: r.type, tags: r.tags || [] }))),
    { temperature: 0.1, model: 'deepseek-chat' }
  );
  return validateTopics(safeJson(response, null), reports);
}
