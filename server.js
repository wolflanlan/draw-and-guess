const http = require("http");
const fs = require("fs");
const path = require("path");
const { WebSocketServer } = require("ws");

// ========== 提示词库 ==========
const WORD_BANK = [
  "苹果","香蕉","西瓜","草莓","葡萄","橙子","芒果","菠萝",
  "大象","长颈鹿","熊猫","老虎","狮子","企鹅","海豚","蝴蝶",
  "太阳","月亮","星星","彩虹","闪电","雪花","火山","海浪",
  "自行车","汽车","飞机","火箭","轮船","火车","坦克","潜水艇",
  "电脑","手机","电视机","照相机","眼镜","雨伞","时钟","书本",
  "足球","篮球","羽毛球","乒乓球","滑雪","游泳","拳击","射箭",
  "钢琴","吉他","小提琴","麦克风","生日蛋糕","冰淇淋","汉堡","披萨",
  "房子","城堡","埃菲尔铁塔","自由女神像","长城","金字塔","摩天轮","灯塔",
  "超人","蜘蛛侠","孙悟空","圣诞老人","机器人","外星人","恐龙","独角兽",
  "爱心","笑脸","剪刀","钥匙","钻石","皇冠","魔法棒","奖杯",
  "向日葵","玫瑰","仙人掌","蘑菇","椰子树","枫叶","四叶草","竹子",
  "打哈欠","打喷嚏","跳绳","吹气球","荡秋千","放风筝","骑自行车","跳舞",
  "刷牙","打电话","拍照","钓鱼","下棋","画画","唱歌","跑步",
  "猫","狗","兔子","乌龟","金鱼","鹦鹉","蜗牛","螃蟹",
  "面条","饺子","火锅","爆米花","棒棒糖","薯条","寿司","棉花糖",
  "目瞪口呆","手舞足蹈","眉飞色舞","泪流满面","五体投地","张牙舞爪","狼吞虎咽","金鸡独立",
  "医生","警察","消防员","厨师","宇航员","海盗","忍者","魔术师",
  "口红","高跟鞋","领带","背包","墨镜","围巾","手套","帽子",
  "过山车","碰碰车","旋转木马","蹦极","滑梯","秋千","跷跷板","蹦床",
  "一箭双雕","画蛇添足","对牛弹琴","守株待兔","坐井观天","狐假虎威","画龙点睛","亡羊补牢",
  "鸡飞蛋打","虎头蛇尾","鹤立鸡群","狗急跳墙","叶公好龙","掩耳盗铃","拔苗助长","杯弓蛇影"
];

// ========== 游戏房间 ==========
const rooms = {}; // roomCode -> roomState

function createRoom() {
  const code = Math.random().toString(36).substring(2, 6).toUpperCase();
  rooms[code] = {
    code,
    players: [],      // [{ws, id, name, score, ready: false}]
    gameState: "waiting", // waiting | playing
    drawerIdx: 0,
    currentWord: "",
    roundNumber: 0,
    totalRounds: 5,
    roundTime: 60,
    minPlayers: 2,
    maxPlayers: 5,
    timerInterval: null,
    timeLeft: 0,
    usedWords: [],
    guessedThisRound: new Set()
  };
  return code;
}

function getRoom(code) { return rooms[code]; }

function broadcast(room, msg, excludeWs) {
  const data = JSON.stringify(msg);
  room.players.forEach(p => {
    if (p.ws !== excludeWs && p.ws.readyState === 1) {
      p.ws.send(data);
    }
  });
}

function send(ws, msg) {
  if (ws.readyState === 1) ws.send(JSON.stringify(msg));
}

function getRandomWord(room) {
  const available = WORD_BANK.filter(w => !room.usedWords.includes(w));
  if (available.length === 0) {
    room.usedWords = [];
    return WORD_BANK[Math.floor(Math.random() * WORD_BANK.length)];
  }
  return available[Math.floor(Math.random() * available.length)];
}

// ========== HTTP 静态文件服务 ==========
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css",
  ".js": "application/javascript",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon"
};

const server = http.createServer((req, res) => {
  let filePath = path.join(__dirname, "public", req.url === "/" ? "index.html" : req.url);
  const ext = path.extname(filePath);
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end("Not Found");
    } else {
      res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
      res.end(data);
    }
  });
});

// ========== WebSocket ==========
const wss = new WebSocketServer({ server });

// 心跳保活：移动端浏览器会主动断开空闲 WebSocket，每30秒 ping 一次
const heartbeatInterval = setInterval(() => {
  wss.clients.forEach(ws => {
    if (ws.isAlive === false) {
      ws.terminate();
      return;
    }
    ws.isAlive = false;
    ws.ping();
  });
}, 30000);

wss.on("close", () => clearInterval(heartbeatInterval));

wss.on("connection", (ws) => {
  let playerRoom = null;
  let playerId = null;
  ws.isAlive = true;

  ws.on("pong", () => { ws.isAlive = true; });

  ws.on("message", (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch (e) { return; }

    switch (msg.type) {

      case "create_room": {
        const code = createRoom();
        playerId = "p_" + Math.random().toString(36).substring(2, 8);
        const player = { ws, id: playerId, name: msg.playerName || "玩家", score: 0, ready: false };
        rooms[code].players.push(player);
        playerRoom = code;
        send(ws, { type: "room_created", roomCode: code, playerId, players: roomPlayerList(code) });
        break;
      }

      case "join_room": {
        const room = getRoom(msg.roomCode);
        if (!room) { send(ws, { type: "error", text: "房间不存在" }); return; }
        if (room.gameState !== "waiting") { send(ws, { type: "error", text: "游戏已开始，无法加入" }); return; }
        if (room.players.length >= room.maxPlayers) { send(ws, { type: "error", text: "房间已满（最多" + room.maxPlayers + "人）" }); return; }

        playerId = "p_" + Math.random().toString(36).substring(2, 8);
        const player = { ws, id: playerId, name: msg.playerName || "玩家", score: 0, ready: false };
        room.players.push(player);
        playerRoom = msg.roomCode;
        send(ws, { type: "join_success", roomCode: msg.roomCode, playerId, players: roomPlayerList(msg.roomCode) });
        broadcast(room, { type: "player_list", players: roomPlayerList(msg.roomCode) });
        break;
      }

      case "start_game": {
        const room = getRoom(playerRoom);
        if (!room) return;
        if (room.players.length < room.minPlayers) {
          send(ws, { type: "error", text: "至少需要" + room.minPlayers + "名玩家" }); return;
        }
        // 检查是否所有人已准备
        const allReady = room.players.every(p => p.ready);
        if (!allReady) {
          send(ws, { type: "error", text: "还有玩家未准备" }); return;
        }

        room.totalRounds = msg.totalRounds || 5;
        room.roundTime = msg.roundTime || 60;
        room.gameState = "playing";
        room.roundNumber = 0;
        room.usedWords = [];
        room.players.forEach(p => p.score = 0);
        room.drawerIdx = Math.floor(Math.random() * room.players.length);

        startRound(room);
        break;
      }

      case "toggle_ready": {
        const room = getRoom(playerRoom);
        if (!room || room.gameState !== "waiting") return;
        const player = room.players.find(p => p.id === playerId);
        if (!player) return;
        player.ready = !player.ready;
        broadcast(room, { type: "player_list", players: roomPlayerList(room.code) });
        break;
      }

      case "set_room_config": {
        const room = getRoom(playerRoom);
        if (!room || room.gameState !== "waiting") return;
        if (msg.minPlayers && msg.minPlayers >= 2 && msg.minPlayers <= room.maxPlayers) {
          room.minPlayers = msg.minPlayers;
        }
        if (msg.totalRounds && msg.totalRounds >= 1 && msg.totalRounds <= 10) {
          room.totalRounds = msg.totalRounds;
        }
        broadcast(room, {
          type: "room_config",
          minPlayers: room.minPlayers,
          maxPlayers: room.maxPlayers,
          totalRounds: room.totalRounds,
          roundTime: room.roundTime
        });
        break;
      }

      case "draw_data": {
        const room = getRoom(playerRoom);
        if (!room || room.gameState !== "playing") return;
        const drawer = room.players[room.drawerIdx];
        if (!drawer || drawer.id !== playerId) return; // 只有画图人可以广播
        broadcast(room, { type: "draw_data", data: msg.data }, ws);
        break;
      }

      case "clear_canvas": {
        const room = getRoom(playerRoom);
        if (!room) return;
        const drawer = room.players[room.drawerIdx];
        if (!drawer || drawer.id !== playerId) return;
        broadcast(room, { type: "clear_canvas" }, ws);
        break;
      }

      case "undo": {
        const room = getRoom(playerRoom);
        if (!room) return;
        const drawer = room.players[room.drawerIdx];
        if (!drawer || drawer.id !== playerId) return;
        broadcast(room, { type: "undo" }, ws);
        break;
      }

      case "guess": {
        const room = getRoom(playerRoom);
        if (!room || room.gameState !== "playing") return;
        const guesser = room.players.find(p => p.id === playerId);
        if (!guesser) return;

        // 画图人不能猜
        if (room.players[room.drawerIdx].id === playerId) return;

        const guessText = msg.text.trim();
        broadcast(room, { type: "guess_broadcast", playerName: guesser.name, text: guessText });

        if (guessText === room.currentWord) {
          // 猜对了
          if (room.guessedThisRound.has(playerId)) return; // 已猜对过
          room.guessedThisRound.add(playerId);
          guesser.score += 1;

          broadcast(room, { type: "correct_guess", playerName: guesser.name, word: room.currentWord });

          // 所有人都猜对了就提前结束
          const guesserCount = room.players.length - 1;
          if (room.guessedThisRound.size >= guesserCount) {
            endRound(room);
          }
        }
        break;
      }

      case "skip_round": {
        const room = getRoom(playerRoom);
        if (!room) return;
        const drawer = room.players[room.drawerIdx];
        if (!drawer || drawer.id !== playerId) return;
        endRound(room);
        break;
      }

      case "get_rooms": {
        const list = Object.values(rooms)
          .filter(r => r.gameState === "waiting")
          .map(r => ({ code: r.code, playerCount: r.players.length }));
        send(ws, { type: "room_list", rooms: list });
        break;
      }
    }
  });

  ws.on("close", () => {
    if (playerRoom) {
      const room = getRoom(playerRoom);
      if (room) {
        // 记录离开前是否是画图人
        const wasDrawer = room.gameState === "playing" &&
          room.players[room.drawerIdx]?.ws === ws;

        // 清除该玩家的猜对记录
        if (room.guessedThisRound && playerId) {
          room.guessedThisRound.delete(playerId);
        }

        room.players = room.players.filter(p => p.ws !== ws);

        if (room.players.length === 0) {
          clearInterval(room.timerInterval);
          delete rooms[playerRoom];
        } else {
          if (room.gameState === "playing") {
            // 调整 drawerIdx
            if (room.drawerIdx >= room.players.length) room.drawerIdx = 0;
            broadcast(room, { type: "player_list", players: roomPlayerList(playerRoom) });

            // 如果画图人离开了，立即结束本轮
            if (wasDrawer) {
              broadcast(room, { type: "system_message", text: "画图人已离开，本轮结束" });
              endRound(room);
            }
            // 如果只剩1人，结束游戏
            else if (room.players.length < 2) {
              broadcast(room, { type: "system_message", text: "玩家不足，游戏结束" });
              gameOver(room);
            }
          } else {
            broadcast(room, { type: "player_list", players: roomPlayerList(playerRoom) });
          }
        }
      }
    }
  });
});

function roomPlayerList(code) {
  const room = rooms[code];
  if (!room) return [];
  return room.players.map(p => ({ id: p.id, name: p.name, score: p.score, ready: p.ready }));
}

// ========== 游戏流程 ==========
function startRound(room) {
  room.roundNumber++;
  if (room.roundNumber > room.totalRounds) {
    gameOver(room);
    return;
  }

  room.guessedThisRound = new Set();
  room.currentWord = getRandomWord(room);
  room.usedWords.push(room.currentWord);

  const drawer = room.players[room.drawerIdx];

  // 告知画图人
  send(drawer.ws, {
    type: "round_start_drawer",
    word: room.currentWord,
    roundNumber: room.roundNumber,
    totalRounds: room.totalRounds
  });

  // 告知猜词者
  room.players.forEach(p => {
    if (p.id !== drawer.id) {
      send(p.ws, {
        type: "round_start_guesser",
        drawerName: drawer.name,
        wordLength: room.currentWord.length,
        roundNumber: room.roundNumber,
        totalRounds: room.totalRounds
      });
    }
  });

  // 清空画布
  broadcast(room, { type: "clear_canvas" });

  // 启动计时器
  startTimer(room);
}

function startTimer(room) {
  clearInterval(room.timerInterval);
  room.timeLeft = room.roundTime;

  broadcast(room, { type: "timer_update", timeLeft: room.timeLeft });

  room.timerInterval = setInterval(() => {
    room.timeLeft--;
    broadcast(room, { type: "timer_update", timeLeft: room.timeLeft });
    if (room.timeLeft <= 0) {
      clearInterval(room.timerInterval);
      endRound(room);
    }
  }, 1000);
}

function endRound(room) {
  clearInterval(room.timerInterval);

  broadcast(room, {
    type: "round_end",
    word: room.currentWord,
    scores: roomPlayerList(room)
  });

  // 休息3秒后下一轮
  setTimeout(() => {
    if (room.gameState !== "playing") return;
    room.drawerIdx = (room.drawerIdx + 1) % room.players.length;
    startRound(room);
  }, 3000);
}

function gameOver(room) {
  room.gameState = "waiting";
  clearInterval(room.timerInterval);

  const sorted = [...room.players].sort((a, b) => b.score - a.score);
  broadcast(room, {
    type: "game_over",
    scores: roomPlayerList(room.code),
    winner: sorted[0]?.name || ""
  });
}

// ========== 启动 ==========
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`你画我猜服务器已启动: http://localhost:${PORT}`);
});
