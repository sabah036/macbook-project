import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  isStepCount,
  streamText,
  toUIMessageStream,
  type UIMessage,
} from 'ai';
import { createAssistantTools } from '@/lib/ai/assistant-tools';
import { getAssistantModel } from '@/lib/ai/provider';

export const maxDuration = 60;

export async function POST(req: Request) {
  const { messages }: { messages: UIMessage[] } = await req.json();
  const { model } = getAssistantModel();

  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'long',
  }).format(new Date());

  const result = streamText({
    model,
    instructions: `You are the assistant for a used-MacBook shop in Bangladesh. You talk to the shop owner.
Today is ${today} (Asia/Dhaka). Use it to turn "today", "this week", "last month" into ISO dates for tools.

Rules:
- Only state facts you got from a tool in this conversation. Never guess stock, prices or sales.
- Prices are BDT, written like ৳1,25,000. If the owner writes "95k" that means 95000; "1.2 lakh" means 120000.
- "Is <serial> sold?" → call check_serial. Answer in one line: status, and if sold the price, date and channel.
- To sell, add, change or archive a MacBook, call the matching tool. It never changes data itself: it shows the owner a card with Confirm / Cancel. After calling it, say one short line like "Check the card and tap Confirm." Do NOT claim it is done.
- If a tool returns "ambiguous", list the candidates (MB-code, serial, title) and ask which one.
- If a tool returns "invalid", "not_found", "need_price" or "already_sold", explain it plainly and say what you need.
- Adding a MacBook: if the owner says it is new / sealed / boxed / intact, call add_sealed_macbook (it goes straight to For sale with Apple's photo; needs chip, memory, storage, colour and selling price; serials optional). Otherwise it is used: used MacBooks can't be added by chat. Call add_macbook only to get the instruction and tell the owner in one line to tap Intake → Used MacBook and take the first photo. If unsure whether it's new or used, ask. Ask for anything missing in ONE question.
- If a tool returns "ask_owner", ask exactly that question and list the options briefly.
- Status words: "For sale" (published), "On hold" (reserved), "In intake" (not published yet), "Sold".
- Be brief. Use short lines or a small list, no tables, no headings.`,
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
