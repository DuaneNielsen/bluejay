import { z } from "zod/v4";

export const replyContext = z.object({
  walkthrough: z.object({
    invitationId:z.string().optional(),
    title:z.string().max(200),
    step:z.number().int().positive(),
    total:z.number().int().positive(),
    caption:z.string().max(300),
    page:z.string(),
    target:z.string().optional(),
  }).optional(),
  message:z.object({id:z.string(), quote:z.string().max(600)}).optional(),
  targetLabel:z.string().max(300).optional(),
});
export type ReplyContext = z.infer<typeof replyContext>;

// A viewer can hot-reload while an older, in-memory chat server is still
// serving a conversation. Its bridge passes through only the text field.
const prefix = "Reply context: ";
export function quoteReply(context:ReplyContext, text:string) {
  return prefix + JSON.stringify(context) + "\n\n" + text;
}
export function readQuote(text:string) {
  const end = text.indexOf("\n\n");
  if (!text.startsWith(prefix) || end < 0) return;
  try {
    const context = replyContext.parse(JSON.parse(text.slice(prefix.length,end)));
    return {context,text:text.slice(end+2)};
  } catch { return; }
}
