import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  isStepCount,
  streamText,
  toUIMessageStream,
  type UIMessage,
} from 'ai';
import { createAssistantTools } from '@/lib/ai/assistant-tools';
import { openai } from '@ai-sdk/openai';
import { getAssistantModel } from '@/lib/ai/provider';
import { buildAssistantInstructions } from '@/lib/ai/assistant-prompt';

export const maxDuration = 60;

export async function POST(req: Request) {
  const { messages, voice }: { messages: UIMessage[]; voice?: boolean } = await req.json();
  // Voice conversations need fast replies: use OpenAI when its key is set, otherwise the normal model
  const model =
    voice && process.env.OPENAI_API_KEY
      ? openai(process.env.AI_VOICE_MODEL || 'gpt-4.1-mini')
      : getAssistantModel().model;

  const result = streamText({
    model,
    instructions: buildAssistantInstructions({ voice }),
    messages: await convertToModelMessages(messages),
    tools: createAssistantTools(),
    stopWhen: isStepCount(5),
    maxRetries: 1, // fallbacks handle busy models; don't leave the owner waiting on retries
  });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({
      stream: result.stream,
      onError: (error) => {
      const msg = error instanceof Error ? error.message : String(error);
      if (/quota|rate limit|429/i.test(msg)) {
        return 'The free AI limit is used up for now. Try again in a few minutes, or enable billing on the Gemini API key for higher limits.';
      }
      if (/high demand|overloaded|503|unavailable/i.test(msg)) {
        return 'The AI service is busy right now. Please try again in a moment.';
      }
      if (/api key|permission|401|403/i.test(msg)) {
        return 'The AI key is missing or invalid. Check GOOGLE_GENERATIVE_AI_API_KEY.';
      }
      return `Something went wrong: ${msg}`;
      },
    }),
  });
}
