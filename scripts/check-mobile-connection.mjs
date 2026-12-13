// Read-only live verification using a signed-in local personnel session.
const baseUrl = process.env.PERSONNEL_API_URL || 'http://localhost:5173';
const session = process.env.PERSONNEL_SESSION_COOKIE;
if (!session) throw new Error('Set PERSONNEL_SESSION_COOKIE to your personnel session cookie first.');

const response = await fetch(`${baseUrl}/api/complaints`, {
  headers: { Cookie: `session=${session}` },
  signal: AbortSignal.timeout(15000),
});
const records = await response.json();
if (!response.ok) throw new Error(records.error || 'Could not read complaints.');

console.log(JSON.stringify({
  connected: true,
  visibleComplaints: records.length,
  mobileComplaints: records.filter(record => record.source === 'mobile').length,
  legacyComplaints: records.filter(record => record.source !== 'mobile').length,
  databaseModified: false,
}));
