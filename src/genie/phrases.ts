import { isYes, PREVIEW_REQUEST } from "./confirm";
import type { GenieMessage } from "./types";

/**
 * The few sentences that code says without asking the model, in the user's language.
 * Everything else Genie says comes from the model.
 */
export interface Phrases {
  /** What the model is told about the language of its own words. */
  toModel: string;
  ask(total: string): string;
  placed(place: string, minutes: number): string;
  alreadyPlaced: string;
  /** A yes that came too late. A fresh preview follows. */
  changed: string;
  expired: string;
  invalid: string;
  /** The same, but there is nothing left to preview. */
  nothingLeft: string;
  /** Why there is a second question. */
  above2000(total: string): string;
  overBudget(budget: string, total: string): string;
  shareOverBudget: string;
  askAgain: string;
  modelDown: string;
  unfinished: string;
  cartEmpty: string;
  cartHas(dishes: string, total: string): string;
}

type Language = "english" | "hinglish" | "hindi";

export const PHRASES: Record<Language, Phrases> = {
  english: {
    toModel: "Answer in the language and script of the user's last message. An English message gets an English answer.",
    ask: (total) => `That comes to ${total}. Shall I place the order?`,
    placed: (place, minutes) => `Your order is placed. ${place} should reach you in about ${minutes} minutes.`,
    alreadyPlaced: "That order is already placed. It was not ordered twice.",
    changed: "The order changed after you saw it, so this yes ordered nothing. Here it is as it stands now.",
    expired: "That was more than 10 minutes ago, so this yes ordered nothing. Here is the order again.",
    invalid: "That preview is no longer valid, so this yes ordered nothing. Here is the order again.",
    nothingLeft:
      "That preview is no longer valid and the cart is empty, so this yes ordered nothing. If you ordered somewhere else, ask me where the order is.",
    above2000: (total) => `The total is ${total}, which is above ₹2,000.`,
    overBudget: (budget, total) => `Your usual budget is ${budget}, and this is ${total}.`,
    shareOverBudget: "Someone's share is above their own budget.",
    askAgain: "Nothing is ordered yet. Do you still want it?",
    modelDown:
      "I cannot think right now: the AI model behind me is over its limit or not answering. Try again in a minute. Your cart is safe, and it can still be ordered from the bill.",
    unfinished: "I could not finish that.",
    cartEmpty: "The cart is empty.",
    cartHas: (dishes, total) => `The cart has ${dishes}, ${total} in all.`,
  },
  hinglish: {
    toModel: "Answer in Hinglish, as the user writes: Hindi in Latin letters.",
    ask: (total) => `Total ${total} hua. Order kar doon?`,
    placed: (place, minutes) => `Order ho gaya. ${place} se khana kareeb ${minutes} minute mein aa jayega.`,
    alreadyPlaced: "Yeh order pehle hi ho chuka hai. Do baar nahi hua.",
    changed: "Aapke dekhne ke baad order badal gaya, isliye is haan se kuch order nahi hua. Ab yeh aisa hai.",
    expired: "Use 10 minute se zyada ho gaye, isliye is haan se kuch order nahi hua. Order phir se dekh lijiye.",
    invalid: "Woh preview ab valid nahi hai, isliye is haan se kuch order nahi hua. Order phir se dekh lijiye.",
    nothingLeft:
      "Woh preview ab valid nahi hai aur cart khaali hai, isliye is haan se kuch order nahi hua. Kahin aur se order kiya hai to puchhiye ki order kahan hai.",
    above2000: (total) => `Total ${total} hai, yaani ₹2,000 se zyada.`,
    overBudget: (budget, total) => `Aapka budget ${budget} hai, aur yeh ${total} ka hai.`,
    shareOverBudget: "Kisi ka hissa unke apne budget se zyada hai.",
    askAgain: "Abhi kuch order nahi hua. Phir bhi mangwana hai?",
    modelDown:
      "Abhi mera AI model jawab nahi de raha, ya uski limit khatam ho gayi hai. Ek minute baad phir se koshish kijiye. Aapka cart safe hai, aur bill se order ho sakta hai.",
    unfinished: "Yeh poora nahi ho paya.",
    cartEmpty: "Cart khaali hai.",
    cartHas: (dishes, total) => `Cart mein ${dishes} hai, kul ${total}.`,
  },
  hindi: {
    toModel: "Answer in Hindi in Devanagari, as the user writes.",
    ask: (total) => `कुल ${total} हुए। ऑर्डर कर दूँ?`,
    placed: (place, minutes) => `ऑर्डर हो गया। ${place} से खाना करीब ${minutes} मिनट में आ जाएगा।`,
    alreadyPlaced: "यह ऑर्डर पहले ही हो चुका है। दो बार नहीं हुआ।",
    changed: "आपके देखने के बाद ऑर्डर बदल गया, इसलिए इस हाँ से कुछ ऑर्डर नहीं हुआ। अब यह ऐसा है।",
    expired: "उसे 10 मिनट से ज़्यादा हो गए, इसलिए इस हाँ से कुछ ऑर्डर नहीं हुआ। ऑर्डर फिर से देख लीजिए।",
    invalid: "वह प्रीव्यू अब मान्य नहीं है, इसलिए इस हाँ से कुछ ऑर्डर नहीं हुआ। ऑर्डर फिर से देख लीजिए।",
    nothingLeft:
      "वह प्रीव्यू अब मान्य नहीं है और कार्ट खाली है, इसलिए इस हाँ से कुछ ऑर्डर नहीं हुआ। कहीं और से ऑर्डर किया है तो पूछिए कि ऑर्डर कहाँ है।",
    above2000: (total) => `कुल ${total} है, यानी ₹2,000 से ज़्यादा।`,
    overBudget: (budget, total) => `आपका बजट ${budget} है, और यह ${total} का है।`,
    shareOverBudget: "किसी का हिस्सा उनके अपने बजट से ज़्यादा है।",
    askAgain: "अभी कुछ ऑर्डर नहीं हुआ। फिर भी मंगवाना है?",
    modelDown:
      "अभी मेरा AI मॉडल जवाब नहीं दे रहा, या उसकी सीमा पूरी हो गई है। एक मिनट बाद फिर से कोशिश कीजिए। आपका कार्ट सुरक्षित है, और बिल से ऑर्डर हो सकता है।",
    unfinished: "यह पूरा नहीं हो पाया।",
    cartEmpty: "कार्ट खाली है।",
    cartHas: (dishes, total) => `कार्ट में ${dishes} है, कुल ${total}।`,
  },
};

/** Hindi words in Latin letters that are not English words as well. "do", "to" and "me" are, so they are not here. */
const HINGLISH =
  /\b(aap|aur|bhai|bhi|chahiye|dena|dijiye|hai|haan|hoon|jaldi|kahan|kar|karo|kitna|koi|kuch|kya|lao|mangwa|mangwao|mein|mera|mere|mujhe|nahi|nahin|teekha|thoda|wala|wali|yaar|yeh|zyada)\b/i;

function languageOf(text: string): Language {
  if (/\p{Script=Devanagari}/u.test(text)) return "hindi";
  return HINGLISH.test(text) ? "hinglish" : "english";
}

/** Goes by the last thing the user said in their own words. A bare "yes" or a button does not change the language. */
export function phrasesFor(messages: GenieMessage[]): Phrases {
  const own = messages
    .filter((message) => message.role === "user")
    .map((message) => message.parts.map((part) => (part.type === "text" ? part.text : "")).join(" "))
    .findLast((text) => !isYes(text) && text !== PREVIEW_REQUEST);
  return PHRASES[languageOf(own ?? "")];
}
