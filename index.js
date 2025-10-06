// === Импорты ===
import qrcode from "qrcode-terminal";
import express from "express";
import fs from "fs";
import fetch from "node-fetch";
import { execSync } from "child_process";
import pkg from "whatsapp-web.js";

const { Client, LocalAuth } = pkg;

// === Настройки Hugging Face ===
const HF_TOKEN = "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";
const HF_MODEL = "mistralai/Mistral-7B-Instruct-v0.2";

// === Запрос к Hugging Face ===
async function askHuggingFace(prompt) {
  const models = [
    "microsoft/Phi-3-mini-4k-instruct",
    "tiiuae/falcon-7b-instruct",
    "facebook/blenderbot-400M-distill"
  ];

  for (const model of models) {
    try {
      const res = await fetch(`https://api-inference.huggingface.co/models/${model}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${HF_TOKEN}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          inputs: `Ты — Ерсайын, дружелюбный менеджер школы английского Skyline English 🇬🇧. 
          Твоя цель — помочь человеку записаться на курс Beginner (15 000₸/мес, 3 занятия в неделю). 
          Отвечай с теплом, юмором и доброжелательно. 
          Вопрос клиента: ${prompt}`,
          parameters: { max_new_tokens: 250, temperature: 0.8 },
          options: { wait_for_model: true },
        }),
      });

      if (!res.ok) {
        const text = await res.text();
        console.warn(`Ошибка HF (${model}): ${text}`);
        continue; // пробуем следующую модель
      }

      const data = await res.json();
      const answer =
        data?.[0]?.generated_text ||
        data?.generated_text ||
        data?.outputs?.[0]?.text ||
        "Ой, я что-то задумался 😅";

      return answer.trim();
    } catch (err) {
      console.error(`Ошибка Hugging Face (${model}):`, err.message);
    }
  }

  return "😅 Сервер немного задумался... попробуй позже!";
}


// === Локальная база знаний ===
async function askLocalLLM(question) {
  try {
    const raw = fs.readFileSync("./knowledge.json", "utf8");
    const data = JSON.parse(raw);
    if (!Array.isArray(data)) return null;

    const entry = data.find((item) =>
      question.toLowerCase().includes(item.question.toLowerCase())
    );
    return entry ? entry.answer : null;
  } catch (err) {
    console.error("Ошибка чтения базы знаний:", err);
    return null;
  }
}

// === Путь к Chrome (для macOS ARM) ===
let CHROME_PATH = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
if (!fs.existsSync(CHROME_PATH)) {
  try {
    CHROME_PATH = execSync(
      "which google-chrome-stable || which chromium || which chrome",
      { encoding: "utf-8" }
    ).trim();
  } catch {
    console.warn("⚠️ Chrome не найден, Puppeteer попробует встроенный Chromium");
  }
}

// === Инициализация WhatsApp клиента ===
const client = new Client({
  authStrategy: new LocalAuth(),
  puppeteer: {
    executablePath: CHROME_PATH || undefined,
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  },
});

client.on("qr", (qr) => {
  qrcode.generate(qr, { small: true });
  console.log("📱 Отсканируй QR-код, чтобы подключить WhatsApp.");
});

client.on("ready", () => {
  console.log("✅ WhatsApp бот готов к работе!");
});

client.on("message", async (message) => {
  if (message.from.includes("status") || message.from.endsWith("@broadcast")) return;
  console.log(`💬 ${message.from}: ${message.body}`);

  let reply = await askLocalLLM(message.body);

  // Если человек спрашивает про курс или оплату
  if (/оплат|цена|курс|beginner|стоим|групп|занят|english|англ/i.test(message.body)) {
    const spots = Math.max(2, 5 - (new Date().getDate() % 4)); // создаём "дефицит"
    reply = `🔥 Только сегодня осталось *${spots} места* на курс *Beginner*!  
💰 Стоимость: *15 000₸ / месяц*  
💳 Оплата Kaspi: *8 747 053 5394*  
📸 Отправь чек сюда — и я добавлю тебя в закрытую группу 💬  
📚 Уроки 3 раза в неделю: Вт, Чт и Сб (спиннинг-клаб 🏋️‍♀️)  
🎓 Преподаватель — магистр педагогических наук, выпускник топ вуза РК.  
И да, курс реально 🔥 — не откладывай, а то потом будешь говорить "эх, хотел же 😅"`;
  }

  // Если не нашли ответ в базе, спрашиваем ИИ
  if (!reply) {
    reply = await askHuggingFace(message.body);
  }

  console.log("🤖 Ответ:", reply);
  await message.reply(reply);
});

// === Запуск ===
client.initialize();
const app = express();
app.get("/", (req, res) => res.send("🤖 Skyline English WhatsApp бот с Hugging Face работает!"));
app.listen(3000, () => console.log("🌐 HTTP-сервер запущен на порту 3000"));
