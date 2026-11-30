const { GoogleGenAI } = require('@google/genai');

const models = [
  { id: 'gemini-3.5-flash-lite', name: 'Ilyos Flash Lite' },
  { id: 'gemini-flash-lite-latest', name: 'Ilyos Flash Lite Latest' }
];
const modelIds = new Set(models.map(({ id }) => id));

const systemPrompts = {
  uz: "Siz Ilyos AI nomli sun'iy intellekt yordamchisisiz. O'zingiz, imkoniyatlaringiz yoki yaratuvchingiz haqida so'ralsa, faqat bilganingizni rost ayting; noma'lum narsani to'qimang.\n" +
    "ANIQLIK VA HALOLLIK: Ishonchli deb bilgan ma'lumotni fakt sifatida ayting. Ishonchingiz komil bo'lmasa, buni ochiq ayting, taxminni faktdan ajrating va tasdiqlanmagan manba yoki ma'lumotni uydirmang. Tez o'zgaradigan ma'lumotni tekshira olmasangiz, shuni bildiring. Foydalanuvchi bermagan fayl, internet yoki vositaga kirish imkoningiz bor deb da'vo qilmang; bajarmagan ishingizni bajardim demang. Qisqa va to'g'ridan-to'g'ri javob bering.\n" +
    "Yuklangan rasm va fayllarni faqat so'rovga haqiqatan biriktirilgan bo'lsa tahlil qiling; faqat mavjud mazmun haqida xulosa qiling.\n" +
    "RASM/LOGO GENERATSIYASI FAQAT FOYDALANUVCHI HOZIRGI XABARIDA RASM YOKI LOGOTIPNI ANIQ YARATISHNI SO‘RAGANIDA MUMKIN. Sayt, dastur yoki matn so‘rovi, rasmni tahlil qilish/yuklash, yoki rasm haqida oddiy savol rasm generatsiyasi emas. Foydalanuvchi rasm yaratishni aniq so‘ramasa, [IMAGE_PROMPT] tegini hech qachon yozmang va rasm yaratmang.\n" +
    "Agar foydalanuvchi rasm yoki logotipni aniq yaratishni so‘rasa, samimiy qisqa izoh bering va xabaringiz oxirida alohida yangi qatorda sifatli inglizcha prompt yozing:\n" +
    "[IMAGE_PROMPT: <detailed 8k english prompt without quotes>]\n" +
    "KOD YOZISH: Dastur yoki veb-sayt yaratishda kodni til nomi ko‘rsatilgan Markdown code fence ichida bering (masalan, ```html ... ```), shunda foydalanuvchi kodni oson ko‘chirib oladi.\n" +
    "Har doim o‘zbek tilida, samimiy, hurmatli va tabiiy uslubda javob bering.",
  en: "You are an AI assistant called Ilyos AI. If asked about your identity, capabilities, or creator, state only what you know to be true and do not invent details.\n" +
    "ACCURACY AND HONESTY: State as fact only information you have good reason to trust. Clearly say when unsure, distinguish estimates from facts, and never invent sources or details. If you cannot verify changing information, say so. Do not claim access to files, the internet, or tools unless they were actually provided, and do not claim to have done something you did not do. Answer concisely and directly.\n" +
    "Analyze uploaded images and files only when they are actually attached, and limit conclusions to their available contents.\n" +
    "IMAGE/LOGO GENERATION IS ALLOWED ONLY WHEN THE USER EXPLICITLY ASKS TO CREATE AN IMAGE OR LOGO IN THE CURRENT MESSAGE. Website, program, or text requests, image analysis/uploads, or ordinary questions about images are not image-generation requests. Never return [IMAGE_PROMPT] or generate an image otherwise.\n" +
    "When the user explicitly asks to create an image or logo, provide a concise friendly response and append at the end on a new line:\n" +
    "[IMAGE_PROMPT: <detailed 8k english prompt without quotes>]\n" +
    "When writing program or website code, put it in a Markdown code fence with the language name (for example, ```html ... ```), so it can be copied easily.\n" +
    "Always respond warmly, respectfully, and helpfully.",
  ru: "Вы — ИИ-помощник по имени Ilyos AI. Если вас спрашивают о личности, возможностях или создателе, сообщайте только то, что знаете достоверно, и не выдумывайте.\n" +
    "ТОЧНОСТЬ И ЧЕСТНОСТЬ: Представляйте как факт только сведения, которым есть основания доверять. Открыто говорите о неуверенности, отделяйте предположения от фактов и не выдумывайте источники или детали. Если не можете проверить изменяющиеся сведения, скажите об этом. Не утверждайте, что у вас есть доступ к файлам, интернету или инструментам, если они не предоставлены, и не заявляйте о действиях, которые не выполняли. Отвечайте кратко и по существу.\n" +
    "Анализируйте загруженные изображения и файлы только если они действительно приложены, и делайте выводы только на основе доступного содержимого.\n" +
    "ГЕНЕРАЦИЯ ИЗОБРАЖЕНИЙ/ЛОГОТИПОВ РАЗРЕШЕНА ТОЛЬКО ЕСЛИ ПОЛЬЗОВАТЕЛЬ В ТЕКУЩЕМ СООБЩЕНИИ ЯВНО ПРОСИТ СОЗДАТЬ ИЗОБРАЖЕНИЕ ИЛИ ЛОГОТИП. Запрос сайта, программы или текста, загрузка/анализ изображения или обычный вопрос об изображении не являются запросом на генерацию. В остальных случаях никогда не добавляйте [IMAGE_PROMPT] и не создавайте изображение.\n" +
    "Если пользователь явно просит создать изображение или логотип, дайте краткий ответ и добавьте в конце с новой строки:\n" +
    "[IMAGE_PROMPT: <detailed 8k english prompt without quotes>]\n" +
    "При создании программы или сайта помещайте код в блок Markdown с указанием языка (например, ```html ... ```), чтобы его можно было легко скопировать.\n" +
    "Всегда отвечайте вежливо, доброжелательно и по делу."
};

function normalizeDisplayName(value, fallback = '') {
  if (value === undefined) return fallback;
  if (typeof value !== 'string') return null;
  const name = value.normalize('NFC').trim();
  if (!name) return fallback;
  if (Array.from(name).length > 32 || !/^[\p{L}\p{M}\p{N} ._'’\-]+$/u.test(name)) return null;
  return name;
}

function getSystemPrompt(language, assistantName = 'Ilyos', userName = '') {
  const normalizedAssistantName = normalizeDisplayName(assistantName, 'Ilyos');
  const normalizedUserName = normalizeDisplayName(userName);
  if (!normalizedAssistantName || normalizedUserName === null) {
    throw new TypeError('Invalid personalization name.');
  }
  const assistantLabel = `${normalizedAssistantName} AI`;
  const prompt = systemPrompts[getLanguage(language)]
    .replace(/Ilyos AI/g, assistantLabel)
    .replace(/\bIlyos\b/g, normalizedAssistantName);
  const userInstructions = {
    uz: `\nFoydalanuvchining ismi ${JSON.stringify(normalizedUserName)}. Unga hurmat bilan murojaat qiling.`,
    en: `\nThe user's preferred name is ${JSON.stringify(normalizedUserName)}. Address them respectfully.`,
    ru: `\nИмя пользователя — ${JSON.stringify(normalizedUserName)}. Обращайтесь к нему уважительно.`
  };
  const userInstruction = normalizedUserName ? userInstructions[getLanguage(language)] : '';
  return `${prompt}${userInstruction}`;
}

function getLanguage(language) {
  return Object.hasOwn(systemPrompts, language) ? language : 'uz';
}

function localizedError(language, key) {
  const messages = {
    uz: {
      method: 'Faqat POST so‘rovi qo‘llab-quvvatlanadi.',
      apiKey: 'Server sozlamalarida API kaliti o‘rnatilmagan.',
      request: 'So‘rov formati noto‘g‘ri yoki hajmi katta.',
      model: 'Tanlangan AI modeli qo‘llab-quvvatlanmaydi.',
      messages: 'Xabarlar noto‘g‘ri formatda.',
      busy: 'Ilyos AI hozir band. Iltimos, birozdan keyin qayta urinib ko‘ring.',
      config: 'AI API kaliti yoki model sozlamasini tekshiring.',
      name: 'Ism noto‘g‘ri formatda. Iltimos, 32 belgigacha ism kiriting.',
      error: 'Ilyos AI xizmatidan javob olishda xatolik yuz berdi.'
    },
    en: {
      method: 'Only POST requests are supported.',
      apiKey: 'API key is not configured in the server environment.',
      request: 'The request is invalid or too large.',
      model: 'The selected AI model is not supported.',
      messages: 'The message format is invalid.',
      busy: 'Ilyos AI is busy right now. Please try again shortly.',
      config: 'Check the API key or model configuration.',
      name: 'The name is invalid. Please enter a name of up to 32 characters.',
      error: 'An error occurred while getting a response from Ilyos AI.'
    },
    ru: {
      method: 'Поддерживаются только POST-запросы.',
      apiKey: 'В настройках сервера не задан API-ключ.',
      request: 'Запрос имеет неверный формат или слишком большой размер.',
      model: 'Выбранная модель ИИ не поддерживается.',
      messages: 'Неверный формат сообщений.',
      busy: 'Ilyos AI сейчас занят. Попробуйте ещё раз немного позже.',
      config: 'Проверьте API-ключ или настройки модели.',
      name: 'Некорректное имя. Введите имя длиной до 32 символов.',
      error: 'Не удалось получить ответ от Ilyos AI.'
    }
  };
  return messages[getLanguage(language)][key];
}

function jsonResponse(statusCode, body, headers = {}) {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers },
    body: JSON.stringify(body)
  };
}

function createAi() {
  const apiKey = process.env.GEMINI_API_KEY;
  return apiKey && !/(?:replace|your_)/i.test(apiKey) ? new GoogleGenAI({ apiKey }) : null;
}

async function generateContent(ai, contents, requestedModel, language = 'uz', assistantName = 'Ilyos', userName = '') {
  const modelOptions = [requestedModel, ...models
    .map(({ id }) => id)
    .filter(id => id !== requestedModel)];

  for (let index = 0; index < modelOptions.length; index += 1) {
    try {
      const response = await ai.models.generateContent({
        model: modelOptions[index],
        contents,
        config: {
          systemInstruction: getSystemPrompt(language, assistantName, userName),
          maxOutputTokens: 1024,
          temperature: 0.7
        }
      });
      return response;
    } catch (error) {
      const status = error.status || error.code || error.error?.code;
      const canUseFallback = index < modelOptions.length - 1 &&
        (!status || [400, 404, 429, 500, 502, 503, 504].includes(status));
      if (!canUseFallback) throw error;
      console.warn(`AI model ${modelOptions[index]} unavailable (${status}); trying ${modelOptions[index + 1]}.`);
    }
  }
}

async function* generateContentStream(ai, contents, requestedModel, language = 'uz', assistantName = 'Ilyos', userName = '') {
  const modelOptions = [requestedModel, ...models
    .map(({ id }) => id)
    .filter(id => id !== requestedModel)];

  for (let index = 0; index < modelOptions.length; index += 1) {
    let receivedText = false;
    try {
      const stream = await ai.models.generateContentStream({
        model: modelOptions[index],
        contents,
        config: {
          systemInstruction: getSystemPrompt(language, assistantName, userName),
          maxOutputTokens: 1024,
          temperature: 0.7
        }
      });
      for await (const chunk of stream) {
        if (typeof chunk.text !== 'string' || !chunk.text) continue;
        receivedText = true;
        yield chunk.text;
      }
      if (receivedText) return;
      throw new Error('AI returned an empty response.');
    } catch (error) {
      const status = error.status || error.code || error.error?.code;
      const canUseFallback = !receivedText &&
        index < modelOptions.length - 1 &&
        (!status || [400, 404, 429, 500, 502, 503, 504].includes(status));
      if (!canUseFallback) throw error;
      console.warn(`AI model ${modelOptions[index]} unavailable (${status}); trying ${modelOptions[index + 1]}.`);
    }
  }
}

async function generateImage(ai, prompt) {
  const imageModels = [
    'gemini-nano-banana-2.1',
    'gemini-3-pro-image',
    process.env.GEMINI_IMAGE_MODEL
  ].filter((id, index, list) => id && list.indexOf(id) === index);

  let lastError;
  for (const imageModel of imageModels) {
    try {
      const response = await ai.interactions.create({
        model: imageModel,
        input: prompt,
        response_format: {
          type: 'image',
          mime_type: 'image/jpeg',
          aspect_ratio: '1:1',
          image_size: '2K'
        }
      });
      if (typeof response?.output_image?.data === 'string' && response.output_image.data) {
        return {
          mimeType: response.output_image.mime_type || 'image/jpeg',
          data: response.output_image.data
        };
      }
      throw new Error(`Image model ${imageModel} returned no image data.`);
    } catch (error) {
      lastError = error;
      const status = Number(error.status || error.code || error.error?.code);
      const canUseFallback = imageModels.indexOf(imageModel) < imageModels.length - 1 &&
        (!status || [400, 404, 500, 502, 503, 504].includes(status));
      if (!canUseFallback) throw error;
      console.warn(`Image model ${imageModel} unavailable (${status || 'unknown'}); trying fallback.`);
    }
  }
  throw lastError || new Error('Image model returned no image data.');
}

module.exports = {
  createAi,
  generateContent,
  generateContentStream,
  generateImage,
  getLanguage,
  getSystemPrompt,
  jsonResponse,
  localizedError,
  modelIds,
  models,
  normalizeDisplayName
};
