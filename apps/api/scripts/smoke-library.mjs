import assert from 'node:assert/strict';

const apiUrl = process.env.API_URL || 'http://localhost:3000';
const origin = process.env.AUTH_SMOKE_ORIGIN || 'http://localhost:3001';
const teacherLogin = process.env.TEACHER_LOGIN || 'teacher1';
const teacherPassword = process.env.TEACHER_PASSWORD || 'Pass123!';
const studentLogin = process.env.STUDENT_LOGIN || 'student1';
const studentPassword = process.env.STUDENT_PASSWORD || 'Pass123!';

const send = async (step, url, options) => {
  let response;
  try {
    response = await fetch(url, { ...options, redirect: 'manual' });
  } catch {
    throw new Error(`${step}: request failed`);
  }
  if (!response.ok) throw new Error(`${step}: HTTP ${response.status}`);
  return response;
};

const readJson = async (step, response, allowEmpty = false) => {
  try {
    const text = await response.text();
    return allowEmpty && !text ? null : JSON.parse(text);
  } catch {
    throw new Error(`${step}: invalid JSON response`);
  }
};

const request = async (step, path, { session, method = 'GET', body } = {}) => {
  const response = await send(step, `${apiUrl}${path}`, {
    method,
    headers: {
      cookie: session.cookie,
      ...(body ? { 'content-type': 'application/json' } : null),
      ...(method === 'GET' ? null : { origin, 'x-continuum-user-id': session.userId }),
    },
    ...(body ? { body: JSON.stringify(body) } : null),
  });
  return readJson(step, response, true);
};

const signIn = async (role, username, password) => {
  const response = await send(`${role} sign-in`, `${apiUrl}/auth/sign-in/username`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin },
    body: JSON.stringify({ username, password }),
  });
  const cookie = response.headers
    .getSetCookie()
    .map((value) => value.split(';', 1)[0])
    .join('; ');
  if (!cookie) throw new Error(`${role} sign-in: session cookie is missing`);
  const userId = (await readJson('sign-in', response))?.user?.id;
  if (!userId) throw new Error('sign-in: user id is missing');
  return { cookie, userId };
};

const teacher = await signIn('teacher', teacherLogin, teacherPassword);
const student = await signIn('student', studentLogin, studentPassword);
const studentIdentity = await request('student identity', '/me', { session: student });

const suffix = new Date().toISOString();
const section = await request('create section', '/teacher/library/sections', {
  session: teacher,
  method: 'POST',
  body: { gradeBand: 'grade_10_11', title: `Smoke section ${suffix}` },
});
await request('publish section', `/teacher/library/sections/${section.id}/publish`, {
  session: teacher,
  method: 'PATCH',
});

const lesson = await request('create lesson', '/teacher/library/lessons', {
  session: teacher,
  method: 'POST',
  body: { sectionId: section.id, title: `Smoke lesson ${suffix}` },
});

const pdfObjects = [
  '<< /Type /Catalog /Pages 2 0 R >>',
  '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R >>',
  '<< /Length 0 >>\nstream\n\nendstream',
];
let pdfSource = '%PDF-1.4\n';
const offsets = [0];
for (const [index, object] of pdfObjects.entries()) {
  offsets.push(Buffer.byteLength(pdfSource));
  pdfSource += `${index + 1} 0 obj\n${object}\nendobj\n`;
}
const xrefOffset = Buffer.byteLength(pdfSource);
pdfSource += `xref\n0 ${offsets.length}\n0000000000 65535 f \n`;
for (const offset of offsets.slice(1)) {
  pdfSource += `${String(offset).padStart(10, '0')} 00000 n \n`;
}
pdfSource += `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
const pdf = Buffer.from(pdfSource);
const uploadPdf = async (type, filename) => {
  const query = new URLSearchParams({
    type,
    filename,
    sizeBytes: String(pdf.length),
  });
  const step = `${type} upload`;
  const upload = await send(step, `${apiUrl}/teacher/library/lessons/${lesson.id}/artifacts/upload?${query}`, {
    method: 'PUT',
    headers: { cookie: teacher.cookie, origin, 'x-continuum-user-id': teacher.userId, 'content-type': 'application/pdf' },
    body: pdf,
  });
  return readJson(step, upload);
};

const handout = await uploadPdf('pdf', 'smoke-handout.pdf');
const tasks = await uploadPdf('tasks_pdf', 'smoke-tasks.pdf');
await request('publish lesson', `/teacher/library/lessons/${lesson.id}/publish`, {
  session: teacher,
  method: 'PATCH',
});

await request('grant access', '/teacher/library/access-grants', {
  session: teacher,
  method: 'PUT',
  body: {
    studentId: studentIdentity.user.id,
    gradeBand: 'grade_10_11',
    enabled: true,
  },
});

const catalog = await request('student catalog', '/student/library', { session: student });
const visibleLesson = catalog.gradeBands
  .flatMap((gradeBand) => gradeBand.sections)
  .flatMap((catalogSection) => catalogSection.lessons)
  .find((catalogLesson) => catalogLesson.id === lesson.id);
assert.ok(visibleLesson && visibleLesson.title === lesson.title, 'Student catalog does not match the published lesson');

const detail = await request('student lesson', `/student/library/lessons/${lesson.id}`, {
  session: student,
});
assert.ok(detail.id === lesson.id, 'Unexpected lesson');
assert.ok(detail.section.id === section.id, 'Unexpected section');
const ids = new Set(detail.artifacts.map((artifact) => artifact.id));
assert.ok(ids.size === 2 && handout.id !== tasks.id && ids.has(handout.id) && ids.has(tasks.id), 'Unexpected lesson files');

for (const artifact of detail.artifacts) {
  const view = await request('student file link', `/student/library/artifacts/${artifact.id}/view`, {
    session: student,
  });
  const expectedUrl = `${apiUrl}/student/library/artifacts/${artifact.id}/content`;
  assert.ok(view.url === expectedUrl, 'Unexpected PDF endpoint');
  const file = await send('student PDF view', expectedUrl, { headers: { cookie: student.cookie } });
  assert.equal(file.status, 200, 'Unexpected PDF status');
  const bytes = await file.arrayBuffer().catch(() => { throw new Error('Student PDF read failed'); });
  assert.equal(Buffer.compare(Buffer.from(bytes), pdf), 0, 'Unexpected PDF content');
}

console.log('Library smoke passed: catalog, both PDF uploads, publish, grant and student views.');
