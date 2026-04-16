// ╔══════════════════════════════════════════════════════╗
// ║   🤖 TASKBOT + REFERRAL — Powered by Supabase       ║
// ║   Instalar: npm install node-telegram-bot-api        ║
// ║              @supabase/supabase-js dotenv            ║
// ╚══════════════════════════════════════════════════════╝

require("dotenv").config();

const TelegramBot = require("node-telegram-bot-api");
const { createClient } = require("@supabase/supabase-js");

// ══════════════════════════════════════════
// ⚙️ CONFIGURAÇÃO — via .env
// ══════════════════════════════════════════
const TELEGRAM_TOKEN = process.env.TELEGRAM_TOKEN;
const CHANNEL_LINK   = process.env.CHANNEL_LINK;
const SUPABASE_URL   = process.env.SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY;

if (!TELEGRAM_TOKEN || !SUPABASE_URL || !SUPABASE_ANON_KEY) {
  console.error("❌ Variáveis de ambiente faltando! Verifique o arquivo .env");
  process.exit(1);
}

const bot      = new TelegramBot(TELEGRAM_TOKEN, { polling: true });
const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// ══════════════════════════════════════════
// 🎨 EMOJIS
// ══════════════════════════════════════════
const e = {
  todo: "🔵", done: "✅", fire: "🔥", star: "⭐", trash: "🗑️",
  list: "📋", add: "➕", check: "✔️", wave: "👋", rocket: "🚀",
  sad: "😔", link: "🔗", trophy: "🏆", gift: "🎁", people: "👥",
};

// ══════════════════════════════════════════
// 🔑 ESTADOS
// ══════════════════════════════════════════
const userState = {};

// ══════════════════════════════════════════
// ⌨️ TECLADO PRINCIPAL
// ══════════════════════════════════════════
function mainKeyboard() {
  return {
    reply_markup: {
      keyboard: [
        [{ text: "📋 Ver Tarefas" }, { text: "➕ Nova Tarefa" }],
        [{ text: "✅ Concluir Tarefa" }, { text: "🗑️ Deletar Tarefa" }],
        [{ text: "🔗 Meu Link de Referral" }, { text: "👥 Minhas Indicações" }],
        [{ text: "📊 Estatísticas" }, { text: "🆘 Ajuda" }],
      ],
      resize_keyboard: true,
    },
  };
}

// ══════════════════════════════════════════
// 🛠️ HELPERS — REFERRAL
// ══════════════════════════════════════════
function generateCode(length = 15) {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  return Array.from({ length }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
}

async function getOrCreateReferralCode(username) {
  const { data: existing } = await supabase
    .from("referrals").select("unique_code").eq("username", username).single();
  if (existing) return existing.unique_code;

  const unique_code = generateCode();
  const { data, error } = await supabase
    .from("referrals").insert({ username, unique_code, count: 0 })
    .select("unique_code").single();

  if (error) {
    const { data: retry } = await supabase.from("referrals").select("unique_code").eq("username", username).single();
    return retry?.unique_code || null;
  }
  return data?.unique_code || null;
}

async function getUsernameByCode(code) {
  const { data } = await supabase.from("referrals").select("username").eq("unique_code", code).single();
  return data?.username || null;
}

async function isNewUser(userId) {
  const { data } = await supabase.from("used_referrals").select("user_id").eq("user_id", String(userId)).single();
  return !data;
}

async function registerUser(userId) {
  await supabase.from("used_referrals").upsert({ user_id: String(userId) }, { onConflict: "user_id" });
}

async function incrementReferral(username) {
  const { data } = await supabase.from("referrals").select("count").eq("username", username).single();
  if (data) await supabase.from("referrals").update({ count: data.count + 1 }).eq("username", username);
}

async function getReferralCount(username) {
  const { data } = await supabase.from("referrals").select("count").eq("username", username).single();
  return data?.count || 0;
}

async function getReferralLeaderboard() {
  const { data } = await supabase.from("referrals").select("username, count").order("count", { ascending: false }).limit(10);
  return data || [];
}

// ══════════════════════════════════════════
// 🛠️ HELPERS — TAREFAS
// ══════════════════════════════════════════
function formatTask(task, index) {
  const status = task.done ? e.done : e.todo;
  const title  = task.done ? `~${task.title}~` : task.title;
  const prio   = task.priority === "high" ? e.fire : task.priority === "medium" ? e.star : "";
  return `${index + 1}. ${status} ${title} ${prio}`;
}

async function addTask(chatId, title, priority = "low") {
  const { error } = await supabase.from("tasks").insert({
    telegram_id: String(chatId), title: title.trim(), done: false,
    priority, created_at: new Date().toISOString(),
  });
  if (error) return bot.sendMessage(chatId, "❌ Erro ao salvar tarefa.", mainKeyboard());
  const prioLabel = priority === "high" ? ` ${e.fire} Alta prioridade!` : priority === "medium" ? ` ${e.star} Média` : "";
  bot.sendMessage(chatId, `${e.check} *Tarefa adicionada!*\n\n📝 _${title}_${prioLabel}`, { parse_mode: "Markdown", ...mainKeyboard() });
}

// ══════════════════════════════════════════
// 🚀 /start — com suporte a referral code
// ══════════════════════════════════════════
bot.onText(/\/start(.*)/, async (msg, match) => {
  const chatId   = msg.chat.id;
  const username = msg.from.username;
  const name     = msg.from.first_name || "amigo";
  const code     = match[1]?.trim() || null;

  await supabase.from("users").upsert(
    { telegram_id: String(chatId), name, username: username || null, updated_at: new Date().toISOString() },
    { onConflict: "telegram_id" }
  );

  if (code) {
    const referrerUsername = await getUsernameByCode(code);
    if (!referrerUsername) {
      return bot.sendMessage(chatId, `❌ Código inválido. Mas seja bem-vindo! ${e.rocket}\n\n${e.link} ${CHANNEL_LINK}`, mainKeyboard());
    }
    if (referrerUsername === username) {
      return bot.sendMessage(chatId, `😅 Você não pode usar seu próprio link!`, mainKeyboard());
    }
    if (!(await isNewUser(chatId))) {
      return bot.sendMessage(chatId, `${e.wave} Olá de novo, *${name}*! Você já foi indicado antes.\n\n${e.link} ${CHANNEL_LINK}`, { parse_mode: "Markdown", ...mainKeyboard() });
    }
    await incrementReferral(referrerUsername);
    await registerUser(chatId);
    const count = await getReferralCount(referrerUsername);
    return bot.sendMessage(chatId,
      `${e.gift} *Bem-vindo, ${name}!*\n\nVocê foi indicado por *@${referrerUsername}* — ele ganhou +1 indicação (total: ${count})! ${e.trophy}\n\n${e.link} ${CHANNEL_LINK}`,
      { parse_mode: "Markdown", ...mainKeyboard() }
    );
  }

  bot.sendMessage(chatId,
    `${e.wave} *Olá, ${name}!* Bem-vindo ao *TaskBot* ${e.rocket}\n\n📋 Gerencie suas tarefas\n${e.fire} Priorize o que importa\n${e.link} Indique amigos e suba no ranking\n${e.trophy} Veja quem mais indica\n\nO que vamos fazer hoje?`,
    { parse_mode: "Markdown", ...mainKeyboard() }
  );
});

// ══════════════════════════════════════════
// 🔗 Meu Link de Referral
// ══════════════════════════════════════════
bot.onText(/🔗 Meu Link de Referral|\/referral/, async (msg) => {
  const chatId   = msg.chat.id;
  const username = msg.from.username;
  if (!username) return bot.sendMessage(chatId, "❌ Você precisa de um @username no Telegram para ter link de referral.", mainKeyboard());

  const code = await getOrCreateReferralCode(username);
  if (!code) return bot.sendMessage(chatId, "❌ Erro ao gerar link.", mainKeyboard());

  const botInfo = await bot.getMe();
  const link    = `https://t.me/${botInfo.username}?start=${code}`;
  bot.sendMessage(chatId,
    `${e.link} *Seu Link de Referral:*\n\n\`${link}\`\n\nCompartilhe e ganhe pontos por cada novo usuário! ${e.trophy}`,
    { parse_mode: "Markdown", ...mainKeyboard() }
  );
});

// ══════════════════════════════════════════
// 👥 Minhas Indicações + Ranking
// ══════════════════════════════════════════
bot.onText(/👥 Minhas Indicações|\/check/, async (msg) => {
  const chatId   = msg.chat.id;
  const username = msg.from.username;
  if (!username) return bot.sendMessage(chatId, "❌ Você precisa de um @username no Telegram.", mainKeyboard());

  const count       = await getReferralCount(username);
  const leaderboard = await getReferralLeaderboard();
  const myRank      = leaderboard.findIndex((r) => r.username === username) + 1;
  const rankText    = myRank > 0 ? `\n${e.trophy} Posição no ranking: *#${myRank}*` : "";

  let lbText = `\n\n*🏆 Top Indicadores:*\n`;
  leaderboard.slice(0, 5).forEach((r, i) => {
    const medal = ["🥇", "🥈", "🥉", "4️⃣", "5️⃣"][i];
    const you   = r.username === username ? " ← você" : "";
    lbText += `${medal} @${r.username} — ${r.count} indicações${you}\n`;
  });

  bot.sendMessage(chatId,
    `${e.people} *Suas Indicações*\n\nTotal: *${count}* pessoas${rankText}${count === 0 ? "\n\n_Use /referral para pegar seu link!_" : ""}${lbText}`,
    { parse_mode: "Markdown", ...mainKeyboard() }
  );
});

// ══════════════════════════════════════════
// 📋 Ver Tarefas
// ══════════════════════════════════════════
bot.onText(/\/list|📋 Ver Tarefas/, async (msg) => {
  const chatId = msg.chat.id;
  const { data: tasks } = await supabase.from("tasks").select("*").eq("telegram_id", String(chatId)).order("created_at", { ascending: true });
  if (!tasks || tasks.length === 0)
    return bot.sendMessage(chatId, `${e.sad} Nenhuma tarefa ainda!\n\nClique em *➕ Nova Tarefa*.`, { parse_mode: "Markdown", ...mainKeyboard() });

  const pending = tasks.filter((t) => !t.done);
  const done    = tasks.filter((t) => t.done);
  let text = `${e.list} *Suas Tarefas* (${tasks.length} total)\n\n`;
  if (pending.length > 0) { text += `*📌 Pendentes (${pending.length}):*\n`; pending.forEach((t, i) => (text += formatTask(t, i) + "\n")); }
  if (done.length > 0)    { text += `\n*${e.done} Concluídas (${done.length}):*\n`; done.forEach((t, i) => (text += formatTask(t, i) + "\n")); }
  text += `\n_Use /done [número] para concluir_`;
  bot.sendMessage(chatId, text, { parse_mode: "Markdown", ...mainKeyboard() });
});

// ══════════════════════════════════════════
// ➕ Nova Tarefa
// ══════════════════════════════════════════
bot.onText(/➕ Nova Tarefa/, (msg) => {
  const chatId = msg.chat.id;
  userState[chatId] = { action: "awaiting_task" };
  bot.sendMessage(chatId, `${e.add} *Nova Tarefa*\n\nDigite o nome:\n_(ou /cancelar)_`, { parse_mode: "Markdown", reply_markup: { keyboard: [[{ text: "/cancelar" }]], resize_keyboard: true } });
});

bot.onText(/\/add (.+)/, async (msg, match) => {
  let title = match[1], priority = "low";
  if (title.startsWith("!alta "))  { priority = "high";   title = title.replace("!alta ", ""); }
  else if (title.startsWith("!media ")) { priority = "medium"; title = title.replace("!media ", ""); }
  await addTask(msg.chat.id, title, priority);
});

// ══════════════════════════════════════════
// ✅ Concluir
// ══════════════════════════════════════════
bot.onText(/✅ Concluir Tarefa/, async (msg) => {
  const chatId = msg.chat.id;
  const { data: tasks } = await supabase.from("tasks").select("*").eq("telegram_id", String(chatId)).eq("done", false).order("created_at", { ascending: true });
  if (!tasks || tasks.length === 0) return bot.sendMessage(chatId, `${e.done} Nenhuma pendente! Você está em dia!`, mainKeyboard());
  let text = `${e.check} *Qual concluir?*\n\n`;
  tasks.forEach((t, i) => (text += `${i + 1}. ${t.title}\n`));
  userState[chatId] = { action: "awaiting_done", tasks };
  bot.sendMessage(chatId, text, { parse_mode: "Markdown", reply_markup: { keyboard: [[{ text: "/cancelar" }]], resize_keyboard: true } });
});

bot.onText(/\/done (\d+)/, async (msg, match) => {
  const chatId = msg.chat.id;
  const index  = parseInt(match[1]) - 1;
  const { data: tasks } = await supabase.from("tasks").select("*").eq("telegram_id", String(chatId)).eq("done", false).order("created_at", { ascending: true });
  if (!tasks || index < 0 || index >= tasks.length) return bot.sendMessage(chatId, "❌ Número inválido.", mainKeyboard());
  await supabase.from("tasks").update({ done: true, done_at: new Date().toISOString() }).eq("id", tasks[index].id);
  bot.sendMessage(chatId, `${e.done} *"${tasks[index].title}"* concluída! ${e.rocket}`, { parse_mode: "Markdown", ...mainKeyboard() });
});

// ══════════════════════════════════════════
// 🗑️ Deletar
// ══════════════════════════════════════════
bot.onText(/🗑️ Deletar Tarefa/, async (msg) => {
  const chatId = msg.chat.id;
  const { data: tasks } = await supabase.from("tasks").select("*").eq("telegram_id", String(chatId)).order("created_at", { ascending: true });
  if (!tasks || tasks.length === 0) return bot.sendMessage(chatId, "Nenhuma tarefa para deletar.", mainKeyboard());
  let text = `${e.trash} *Qual deletar?*\n\n`;
  tasks.forEach((t, i) => (text += `${i + 1}. ${t.done ? "✅" : "🔵"} ${t.title}\n`));
  userState[chatId] = { action: "awaiting_delete", tasks };
  bot.sendMessage(chatId, text, { parse_mode: "Markdown", reply_markup: { keyboard: [[{ text: "/cancelar" }]], resize_keyboard: true } });
});

bot.onText(/\/delete (\d+)/, async (msg, match) => {
  const chatId = msg.chat.id;
  const index  = parseInt(match[1]) - 1;
  const { data: tasks } = await supabase.from("tasks").select("*").eq("telegram_id", String(chatId)).order("created_at", { ascending: true });
  if (!tasks || index < 0 || index >= tasks.length) return bot.sendMessage(chatId, "❌ Número inválido.", mainKeyboard());
  await supabase.from("tasks").delete().eq("id", tasks[index].id);
  bot.sendMessage(chatId, `${e.trash} Deletada!`, mainKeyboard());
});

// ══════════════════════════════════════════
// 📊 Estatísticas
// ══════════════════════════════════════════
bot.onText(/\/stats|📊 Estatísticas/, async (msg) => {
  const chatId   = msg.chat.id;
  const username = msg.from.username;
  const { data: tasks } = await supabase.from("tasks").select("*").eq("telegram_id", String(chatId));
  const referralCount = username ? await getReferralCount(username) : 0;
  const total   = tasks?.length || 0;
  const done    = tasks?.filter((t) => t.done).length || 0;
  const percent = total > 0 ? Math.round((done / total) * 100) : 0;
  const high    = tasks?.filter((t) => t.priority === "high" && !t.done).length || 0;
  const bar     = "▓".repeat(Math.floor(percent / 10)) + "░".repeat(10 - Math.floor(percent / 10));
  bot.sendMessage(chatId,
    `📊 *Suas Estatísticas*\n\n*Tarefas:*\n${bar} ${percent}%\n✅ Concluídas: *${done}*\n🔵 Pendentes: *${total - done}*\n🔥 Alta prioridade: *${high}*\n📋 Total: *${total}*\n\n*Referral:*\n${e.people} Indicações: *${referralCount}*\n\n${percent === 100 && total > 0 ? "🏆 Tudo concluído!" : percent >= 50 ? "🚀 Indo muito bem!" : "💪 Bora lá!"}`,
    { parse_mode: "Markdown", ...mainKeyboard() }
  );
});

// ══════════════════════════════════════════
// 🆘 Ajuda
// ══════════════════════════════════════════
bot.onText(/\/help|🆘 Ajuda/, (msg) => {
  bot.sendMessage(msg.chat.id,
    `*🤖 Comandos:*\n\n*📋 Tarefas:*\n/add Tarefa\n/add !alta Tarefa urgente\n/list — ver todas\n/done 1 — concluir\n/delete 2 — deletar\n\n*🔗 Referral:*\n/referral — seu link\n/check — indicações + ranking\n\n*📊 Geral:*\n/stats — estatísticas\n/start — reiniciar`,
    { parse_mode: "Markdown", ...mainKeyboard() }
  );
});

bot.onText(/\/cancelar/, (msg) => {
  delete userState[msg.chat.id];
  bot.sendMessage(msg.chat.id, "↩️ Cancelado.", mainKeyboard());
});

// ══════════════════════════════════════════
// 📨 ESTADOS
// ══════════════════════════════════════════
bot.on("message", async (msg) => {
  const chatId = msg.chat.id, text = msg.text, state = userState[chatId];
  if (!state || !text || text.startsWith("/")) return;

  if (state.action === "awaiting_task") { delete userState[chatId]; return addTask(chatId, text); }

  const index = parseInt(text) - 1;
  if (state.action === "awaiting_done") {
    if (isNaN(index) || index < 0 || index >= state.tasks.length) return bot.sendMessage(chatId, "❌ Número inválido.", mainKeyboard());
    await supabase.from("tasks").update({ done: true, done_at: new Date().toISOString() }).eq("id", state.tasks[index].id);
    delete userState[chatId];
    return bot.sendMessage(chatId, `${e.done} *"${state.tasks[index].title}"* concluída!`, { parse_mode: "Markdown", ...mainKeyboard() });
  }
  if (state.action === "awaiting_delete") {
    if (isNaN(index) || index < 0 || index >= state.tasks.length) return bot.sendMessage(chatId, "❌ Número inválido.", mainKeyboard());
    await supabase.from("tasks").delete().eq("id", state.tasks[index].id);
    delete userState[chatId];
    return bot.sendMessage(chatId, `${e.trash} Deletada!`, mainKeyboard());
  }
});

console.log("🤖 TaskBot + Referral rodando!");
