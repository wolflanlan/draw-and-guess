# 你画我猜 - 多人联网版

基于 Node.js + WebSocket 的实时多人你画我猜游戏，支持 PC 和移动端。

## 功能特性

- 多人实时联网（2-5人）
- 画布绘制 + 实时同步
- 准备系统（所有人准备后房主开始）
- 房间设置（人数、轮数可调）
- 断线重连（指数退避，最多5次）
- 心跳保活（移动端防断连）
- 160+ 提示词库（含成语）
- 画笔颜色/粗细可调
- 撤销、清屏、跳过

## 技术栈

| 层 | 技术 |
|----|------|
| 服务端 | Node.js + ws (WebSocket) |
| 客户端 | 原生 HTML5 Canvas + JavaScript |
| 通信 | WebSocket (wss://) |
| 部署 | Railway / 任意支持 Node.js 的云平台 |

## 项目结构

```
DrawAndGuess/
├── server.js          # 服务端（WebSocket + 游戏逻辑）
├── public/
│   └── index.html     # 客户端（画布 + UI + 重连）
├── package.json       # 依赖配置
├── railway.toml       # Railway 部署配置
└── .gitignore
```

## 本地运行

### 1. 安装依赖

```bash
cd DrawAndGuess
npm install
```

### 2. 启动服务器

```bash
npm start
```

### 3. 访问游戏

浏览器打开 `http://localhost:3000`

### 4. 局域网联机

同一 WiFi 下，其他设备访问 `http://你的电脑IP:3000`

## 网络部署

### 方案一：Railway（免费，海外）

```bash
# 安装 Railway CLI
npm install -g @railway/cli

# 登录
railway login

# 部署
railway up
```

- 自动分配域名：`xxx.up.railway.app`
- 免费额度：$5/月
- 服务器位置：美国旧金山
- 国内延迟：200-350ms

### 方案二：Render（免费，新加坡）

1. 将代码推送到 GitHub
2. 在 [Render](https://render.com) 创建 Web Service
3. 连接 GitHub 仓库
4. 设置：
   - Build Command: `npm install`
   - Start Command: `npm start`
   - Region: Singapore
5. 自动分配域名：`xxx.onrender.com`
- 免费额度：750小时/月
- 15分钟无请求自动休眠（唤醒需30-60秒）
- 国内延迟：80-150ms

### 方案三：Cloudflare Tunnel（免费，延迟最低）

无需公网 IP，本地运行，通过 Cloudflare 隧道暴露到公网。

```bash
# 下载 cloudflared
# https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/

# 启动隧道
cloudflared tunnel --url http://localhost:3000
```

- 自动分配域名：`xxx.trycloudflare.com`
- 延迟取决于本地网络
- 零信任安全模型，不暴露真实 IP

### 方案四：国内云服务器（推荐，延迟最低）

#### 腾讯云轻量应用服务器（香港）

1. 购买：2核4G 3M，约 ¥50-80/月
2. 系统选择 Ubuntu 22.04
3. SSH 登录后执行：

```bash
# 安装 Node.js
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt-get install -y nodejs

# 安装 Nginx
sudo apt-get install -y nginx

# 上传项目文件到 /home/ubuntu/DrawAndGuess
# 安装依赖
cd /home/ubuntu/DrawAndGuess
npm install

# 安装 PM2 进程守护
npm install -g pm2
pm2 start server.js
pm2 save
pm2 startup

# 配置 Nginx 反向代理
sudo tee /etc/nginx/sites-available/draw > /dev/null << 'EOF'
server {
    listen 80;
    server_name 你的域名或IP;

    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
EOF

sudo ln -s /etc/nginx/sites-available/draw /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl restart nginx
```

- 国内延迟：30-80ms
- 无需备案（香港节点）
- 需自行配置 HTTPS（Let's Encrypt 免费证书）

### 方案五：阿里云轻量应用服务器（香港）

与腾讯云类似，价格约 ¥60/月，2核2G 3M。

## 游戏玩法

1. **创建房间**：输入昵称 → 点击"创建房间" → 获得4位房间号
2. **设置参数**：选择最少人数和总轮数
3. **邀请玩家**：将房间号发给朋友，他们输入房间号加入
4. **准备**：所有人点击"准备"按钮
5. **开始游戏**：房主点击"开始游戏"
6. **画图**：画图人根据提示词作画，猜词者输入答案
7. **计分**：猜对 +1 分，5轮后总分最高者获胜

## 常见问题

### 移动端连接断开

- 确保使用 HTTPS 访问（`https://` 开头）
- 避免锁屏或切后台
- 代码已内置心跳保活和断线重连

### 显示"未连接"

- 检查服务器是否在线
- 尝试手动输入服务器地址
- 切换 WiFi 或移动数据网络
- 清除浏览器缓存后刷新

### 画布不显示

- 确保浏览器支持 HTML5 Canvas
- 推荐使用 Chrome / Firefox / Safari
