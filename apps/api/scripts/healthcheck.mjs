// Docker imposes a three-second deadline. Probe this container only.
try {
  const response = await fetch('http://127.0.0.1:3000/health', {
    redirect: 'error',
    signal: AbortSignal.timeout(2000),
  });
  if (!response.ok) process.exitCode = 1;
} catch {
  process.exitCode = 1;
}
