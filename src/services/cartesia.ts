// BYOK Cartesia TTS. Requests go through the Electron main process (no CORS, files saved to disk).
export async function testCartesiaConnection(apiKey: string): Promise<{ ok: boolean; message: string }> {
  if (!apiKey.trim()) return { ok: false, message: 'API Key দিন' };
  if (!window.motionflowAPI) return { ok: false, message: 'ডেস্কটপ অ্যাপে চালান' };
  return window.motionflowAPI.ttsTest(apiKey.trim());
}
