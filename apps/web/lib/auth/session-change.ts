const channelName = 'continuum:session';

function openChannel() {
  try {
    return new window.BroadcastChannel(channelName);
  } catch {
    // In restricted browsers the session is still checked on tab return.
    return null;
  }
}

function closeChannel(channel: BroadcastChannel) {
  try { channel.close(); } catch { /* Notification is optional. */ }
}

export function notifySessionChange() {
  const channel = openChannel();
  if (!channel) return;
  try {
    channel.postMessage('changed');
  } catch {
    // A notification failure must not turn a successful sign-in or sign-out into an error.
  } finally {
    closeChannel(channel);
  }
}

export function observeSessionChanges(onChange: () => void) {
  const channel = openChannel();
  if (!channel) return;
  channel.onmessage = ({ data }) => { if (data === 'changed') onChange(); };
  return () => {
    channel.onmessage = null;
    closeChannel(channel);
  };
}
