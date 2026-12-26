// Identify multilingual holiday notices in external government publications.
export const mentionsHoliday = text => /holiday|calendar|avkash|अवकाश|సెలవ/i.test(text);
