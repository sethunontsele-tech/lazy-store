import { GoogleGenAI, ThinkingLevel, Modality, Type } from "@google/genai";

const apiKey = process.env.GEMINI_API_KEY as string;
const ai = new GoogleGenAI({ apiKey });

export const getChatModel = () => {
  return ai.chats.create({
    model: "gemini-3-flash-preview",
    config: {
      systemInstruction: "You are a helpful assistant for Sethu's donation app. Your goal is to help users understand how to donate to Sethu via PayPal (sethunontsele@gmail.com). Be polite, encouraging, and clear. You can also answer general questions about Sethu if the user asks, using Google Search to find relevant information if needed.",
      tools: [{ googleSearch: {} }],
    },
  });
};

export const getThinkingModel = () => {
  return ai.models.generateContent({
    model: "gemini-3.1-pro-preview",
    contents: "", // To be filled
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH }
    }
  });
};

export const generateSpeech = async (text: string) => {
  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash-preview-tts",
    contents: [{ parts: [{ text }] }],
    config: {
      responseModalities: [Modality.AUDIO],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName: 'Kore' },
        },
      },
    },
  });

  const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (base64Audio) {
    const audioBlob = new Blob([Uint8Array.from(atob(base64Audio), c => c.charCodeAt(0))], { type: 'audio/pcm' });
    return URL.createObjectURL(audioBlob);
  }
  return null;
};

export const transcribeAudio = async (base64Audio: string) => {
  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: {
      parts: [
        { inlineData: { data: base64Audio, mimeType: "audio/wav" } },
        { text: "Transcribe this audio exactly." }
      ]
    }
  });
  return response.text;
};
