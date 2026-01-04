# PostgreSQL Manager

A modern web application to manage PostgreSQL databases with pgvector support, deployable on Coolify.

![PostgreSQL Manager](https://img.shields.io/badge/PostgreSQL-Manager-blue)
![pgvector](https://img.shields.io/badge/pgvector-Supported-green)
![Docker](https://img.shields.io/badge/Docker-Ready-blue)

## Features

- 🔌 **Connection Manager** - Connect to any PostgreSQL database
- 📊 **Table Explorer** - Browse schemas, tables, and structures
- 📝 **Data Grid** - View, edit, insert, and delete records
- 🔍 **SQL Editor** - Execute custom queries with syntax highlighting
- 🧮 **Vector Search** - pgvector similarity search
- 📤 **Export Data** - Export to CSV or JSON
- 🌙 **Dark Mode** - Modern dark theme

## Quick Start

### Local Development

```bash
# Install dependencies
npm install

# Start the server
npm run dev

# Open http://localhost:3000
```

### Docker

```bash
# Build and run
docker-compose up --build

# Or build manually
docker build -t postgres-manager .
docker run -p 3000:3000 postgres-manager
```

### Coolify Deployment

1. Create a new service in Coolify
2. Select "Docker Compose" or "Dockerfile"
3. Point to this repository
4. Deploy!

## Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `PORT` | Server port | `3000` |

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/connect` | Connect to database |
| POST | `/api/disconnect` | Disconnect |
| GET | `/api/schemas` | List schemas |
| GET | `/api/tables` | List tables |
| GET | `/api/tables/:name/structure` | Get table structure |
| GET | `/api/tables/:name/data` | Get table data |
| POST | `/api/query` | Execute SQL query |
| POST | `/api/vector-search` | Vector similarity search |
| GET | `/api/export/:name` | Export table data |

## License

MIT
