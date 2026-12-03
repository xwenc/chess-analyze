# Knightlab 国际象棋分析

React + TypeScript 前端、FastAPI 后端、Stockfish UCI 引擎、MySQL 数据库，通过 Docker Compose 部署。棋盘主视图使用绿色与米白格子、大坐标和本地 SVG 棋子；棋盘、教练和分析面板采用独立三栏布局，教练位于中间，分析面板常驻最右侧并独立滚动；窄屏可横向滚动，三栏互不遮挡。默认从标准初始局面开始。

## Docker 部署

需要 Docker Engine / Docker Desktop 与 Docker Compose。

```sh
cp .env.example .env
# 编辑 .env，设置 MYSQL_PASSWORD 和 MYSQL_ROOT_PASSWORD
 docker compose up --build -d
```

打开 http://localhost:8080 。前端通过 Nginx 将 `/api` 转发到后端。数据库仅在容器网络中开放，数据保存在 `mysql_data` 卷。首次启动需拉取镜像和安装依赖。

```sh
docker compose logs -f backend
docker compose down
```

`docker compose down -v` 会删除数据库卷及所有棋局，请谨慎操作。通过 `.env` 中 `PORT` 修改访问端口。

## 功能

- 与 Stockfish 机器人对弈：选择执白/执黑，入门、休闲、挑战、大师四档难度（UCI Skill Level 0/5/12/20，并非 Elo 等级）。机器人自动应手，支持复盘后返回最新局面、重新开始和转为自由分析；教练建议重走会退出对弈模式。

- 支持鼠标和触屏拖拽走棋，非法落点或拖出棋盘时回到原位；点击棋子显示合法走法；支持王车易位、吃过路兵，升变默认为皇后。
- PGN 文本或文件导入、FEN 局面导入、PGN 下载、FEN 复制。
- 逐步复盘、首末步跳转、棋盘翻转；键盘 ← 后退一步、→ 前进一步，输入文本、操作选择框、拖拽或打开弹窗时不触发；复盘后走棋会替换后续主线。
- 真实 Stockfish 分析：3 条候选路线，白方视角评分、杀棋距离，深度 12–22。
- 单次分析最多 4 秒；最多并发 2 个引擎任务，避免资源耗尽。实际搜索深度可能低于设置值。
- 教练头像与气泡逐步点评：从走棋方视角比较引擎最佳走法与实际走法；损失达到 0.5 / 1 / 2 兵时分别标记不够精确 / 失误 / 严重失误。分数为内部启发式评分，非 Chess.com 准确率。
- 评价较低时可回到走棋前查看建议，金色箭头标明起点与落点；教练提示支持收起，分析失败可重试。
- 保存棋局到 MySQL、载入最近 100 盘棋局；内置 Morphy 1858 年歌剧院之局。
- 响应式中文界面；引擎不可用时显示错误，不生成模拟评分。

当前是共享的本地工作空间，没有账号与权限隔离。面向公网使用前需加上认证、HTTPS 和请求限流。未实现整局批量报告或准确率统计。教练评价是有限深度的引擎估算，并非自然语言大模型对话。

## 本地开发

Python 3.10+（Docker 使用 3.12）、Node.js 22。安装本地 Stockfish 后指定路径。

```sh
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
STOCKFISH_PATH=/path/to/stockfish uvicorn app.main:app --reload
```

未设置 `DATABASE_URL` 时开发模式使用 SQLite。使用 MySQL 时设置：
`mysql+pymysql://user:password@localhost:3306/knightlab?charset=utf8mb4`
（特殊密码字符应做 URL 编码）。

另开终端：

```sh
cd frontend
npm ci
npm run dev
```

Vite 将 `/api` 代理到 `localhost:8000`。

## 验证

```sh
cd frontend
npm run build
cd ../backend
python -m pytest tests -q
```

API：`POST /api/bot/move` 接收 `{ "fen": "…", "skill": 5, "moves": ["e4"] }`（moves 为从初始局面开始的 SAN 历史，可省略），返回合法 UCI 走法；`POST /api/review` 接收走棋前 `{ "fen": "…", "move": "e2e4" }`，返回评价、评分和建议；`POST /api/analyze` 接收 `{ "fen": "…", "depth": 16, "multipv": 3 }`；`GET/POST /api/games` 读取/保存棋局；`GET /api/health` 检查数据库和引擎文件。FastAPI 文档在后端 `/docs`（本地端口 8000）；Docker 默认只暴露前端。

## 引擎来源与许可

Stockfish 是 UCI 国际象棋引擎，通过 python-chess 的 UCI 接口调用。Docker 使用 Debian 软件包提供的 Stockfish，版本由该发行版决定，并非自动跟随 upstream 最新版本。官方仓库：https://github.com/official-stockfish/Stockfish 。Stockfish 与 python-chess 使用 GPL-3.0 系列许可证；再分发镜像和应用时需遵守对应许可及源代码提供义务。Debian 包保留 `/usr/share/doc/stockfish` 中的版权资料，对应包源码可从 Debian 软件包归档取得。
