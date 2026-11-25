const ELEVENLABS_API_KEY =
  'sk_a401b975d0acd96edfec44738a68bf585c12c6c460ad4e4d';
// Jessica - Playful, Bright, Warm
const ELEVENLABS_VOICE_ID = 'cgSgspJ2msm6clMCkdW9';

/**
 * Synthesize speech via ElevenLabs and return an HTMLAudioElement (web).
 */
export async function fetchElevenLabsAudio(text: string): Promise<string> {
  const clean = text.replace(/\*\*/g, '').replace(/[#*_`]/g, '').trim();
  const response = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${ELEVENLABS_VOICE_ID}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'xi-api-key': ELEVENLABS_API_KEY,
      },
      body: JSON.stringify({
        text: clean,
        model_id: 'eleven_flash_v2_5',
        voice_settings: {
          stability: 0.5,
          similarity_boost: 0.75,
        },
      }),
    }
  );

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`ElevenLabs error (${response.status}): ${errText}`);
  }

  const blob = await response.blob();
  return URL.createObjectURL(blob);
}
