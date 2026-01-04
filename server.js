require('dotenv').config();
const express = require('express');
const { Pool } = require('pg');
const cors = require('cors');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Database connection pool (lazy initialization)
let pool = null;

// Connect to database
app.post('/api/connect', async (req, res) => {
  try {
    const { connectionString, host, port, database, user, password, useSSL = true } = req.body;

    // Build base config
    let config = connectionString
      ? { connectionString }
      : { host, port: port || 5432, database, user, password };

    // Try with SSL first, then without if it fails
    const sslOptions = useSSL ? { ssl: { rejectUnauthorized: false } } : {};
    config = { ...config, ...sslOptions };

    pool = new Pool(config);

    try {
      // Test connection
      const client = await pool.connect();
      const result = await client.query('SELECT version()');
      client.release();

      res.json({
        success: true,
        version: result.rows[0].version,
        message: 'Connected successfully!'
      });
    } catch (sslError) {
      // If SSL failed, try without SSL
      if (useSSL && sslError.message.includes('SSL')) {
        await pool.end();
        pool = new Pool(connectionString ? { connectionString } : { host, port: port || 5432, database, user, password });

        const client = await pool.connect();
        const result = await client.query('SELECT version()');
        client.release();

        res.json({
          success: true,
          version: result.rows[0].version,
          message: 'Connected successfully (without SSL)!'
        });
      } else {
        throw sslError;
      }
    }
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Disconnect
app.post('/api/disconnect', async (req, res) => {
  try {
    if (pool) {
      await pool.end();
      pool = null;
    }
    res.json({ success: true, message: 'Disconnected' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Check connection status
app.get('/api/status', (req, res) => {
  res.json({ connected: pool !== null });
});

// Get all schemas
app.get('/api/schemas', async (req, res) => {
  if (!pool) return res.status(400).json({ error: 'Not connected' });

  try {
    const result = await pool.query(`
      SELECT schema_name 
      FROM information_schema.schemata 
      WHERE schema_name NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
      ORDER BY schema_name
    `);
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get all tables
app.get('/api/tables', async (req, res) => {
  if (!pool) return res.status(400).json({ error: 'Not connected' });

  try {
    const schema = req.query.schema || 'public';
    const result = await pool.query(`
      SELECT 
        t.table_name,
        t.table_type,
        pg_size_pretty(pg_total_relation_size(quote_ident(t.table_schema) || '.' || quote_ident(t.table_name))) as size,
        (SELECT count(*) FROM information_schema.columns c WHERE c.table_name = t.table_name AND c.table_schema = t.table_schema) as column_count
      FROM information_schema.tables t
      WHERE t.table_schema = $1
      ORDER BY t.table_name
    `, [schema]);
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get table structure
app.get('/api/tables/:name/structure', async (req, res) => {
  if (!pool) return res.status(400).json({ error: 'Not connected' });

  try {
    const schema = req.query.schema || 'public';
    const result = await pool.query(`
      SELECT 
        c.column_name,
        c.data_type,
        c.udt_name,
        c.is_nullable,
        c.column_default,
        c.character_maximum_length,
        c.numeric_precision,
        CASE WHEN pk.column_name IS NOT NULL THEN true ELSE false END as is_primary_key
      FROM information_schema.columns c
      LEFT JOIN (
        SELECT ku.column_name, ku.table_name, ku.table_schema
        FROM information_schema.table_constraints tc
        JOIN information_schema.key_column_usage ku ON tc.constraint_name = ku.constraint_name
        WHERE tc.constraint_type = 'PRIMARY KEY'
      ) pk ON c.column_name = pk.column_name AND c.table_name = pk.table_name AND c.table_schema = pk.table_schema
      WHERE c.table_name = $1 AND c.table_schema = $2
      ORDER BY c.ordinal_position
    `, [req.params.name, schema]);
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get table data with pagination
app.get('/api/tables/:name/data', async (req, res) => {
  if (!pool) return res.status(400).json({ error: 'Not connected' });

  try {
    const schema = req.query.schema || 'public';
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 50;
    const offset = (page - 1) * limit;
    const orderBy = req.query.orderBy || '';
    const orderDir = req.query.orderDir === 'desc' ? 'DESC' : 'ASC';

    const tableName = `"${schema}"."${req.params.name}"`;

    // Get total count
    const countResult = await pool.query(`SELECT count(*) as total FROM ${tableName}`);
    const total = parseInt(countResult.rows[0].total);

    // Get data
    let query = `SELECT * FROM ${tableName}`;
    if (orderBy) {
      query += ` ORDER BY "${orderBy}" ${orderDir}`;
    }
    query += ` LIMIT $1 OFFSET $2`;

    const result = await pool.query(query, [limit, offset]);

    res.json({
      data: result.rows,
      total,
      page,
      limit,
      pages: Math.ceil(total / limit)
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Execute custom SQL query
app.post('/api/query', async (req, res) => {
  if (!pool) return res.status(400).json({ error: 'Not connected' });

  try {
    const { sql } = req.body;
    const startTime = Date.now();
    const result = await pool.query(sql);
    const duration = Date.now() - startTime;

    res.json({
      rows: result.rows,
      rowCount: result.rowCount,
      fields: result.fields?.map(f => ({ name: f.name, dataType: f.dataTypeID })),
      duration
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Insert record
app.post('/api/tables/:name/insert', async (req, res) => {
  if (!pool) return res.status(400).json({ error: 'Not connected' });

  try {
    const schema = req.query.schema || 'public';
    const { data } = req.body;
    const columns = Object.keys(data);
    const values = Object.values(data);
    const placeholders = columns.map((_, i) => `$${i + 1}`);

    const query = `
      INSERT INTO "${schema}"."${req.params.name}" (${columns.map(c => `"${c}"`).join(', ')})
      VALUES (${placeholders.join(', ')})
      RETURNING *
    `;

    const result = await pool.query(query, values);
    res.json({ success: true, row: result.rows[0] });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Update record
app.put('/api/tables/:name/update', async (req, res) => {
  if (!pool) return res.status(400).json({ error: 'Not connected' });

  try {
    const schema = req.query.schema || 'public';
    const { data, where } = req.body;

    const setClauses = Object.keys(data).map((col, i) => `"${col}" = $${i + 1}`);
    const values = [...Object.values(data), ...Object.values(where)];
    const whereClauses = Object.keys(where).map((col, i) => `"${col}" = $${Object.keys(data).length + i + 1}`);

    const query = `
      UPDATE "${schema}"."${req.params.name}"
      SET ${setClauses.join(', ')}
      WHERE ${whereClauses.join(' AND ')}
      RETURNING *
    `;

    const result = await pool.query(query, values);
    res.json({ success: true, row: result.rows[0] });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Delete record
app.delete('/api/tables/:name/delete', async (req, res) => {
  if (!pool) return res.status(400).json({ error: 'Not connected' });

  try {
    const schema = req.query.schema || 'public';
    const { where } = req.body;

    const whereClauses = Object.keys(where).map((col, i) => `"${col}" = $${i + 1}`);
    const values = Object.values(where);

    const query = `
      DELETE FROM "${schema}"."${req.params.name}"
      WHERE ${whereClauses.join(' AND ')}
      RETURNING *
    `;

    const result = await pool.query(query, values);
    res.json({ success: true, deleted: result.rowCount });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Vector similarity search (pgvector)
app.post('/api/vector-search', async (req, res) => {
  if (!pool) return res.status(400).json({ error: 'Not connected' });

  try {
    const { table, vectorColumn, queryVector, limit = 10, schema = 'public' } = req.body;

    // Format vector for pgvector
    const vectorStr = `[${queryVector.join(',')}]`;

    const query = `
      SELECT *, "${vectorColumn}" <-> $1::vector as distance
      FROM "${schema}"."${table}"
      ORDER BY "${vectorColumn}" <-> $1::vector
      LIMIT $2
    `;

    const result = await pool.query(query, [vectorStr, limit]);
    res.json({ rows: result.rows });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get vector columns info
app.get('/api/vector-columns', async (req, res) => {
  if (!pool) return res.status(400).json({ error: 'Not connected' });

  try {
    const result = await pool.query(`
      SELECT 
        c.table_schema,
        c.table_name, 
        c.column_name,
        c.udt_name
      FROM information_schema.columns c
      WHERE c.udt_name = 'vector'
      ORDER BY c.table_schema, c.table_name, c.column_name
    `);
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Export table data
app.get('/api/export/:name', async (req, res) => {
  if (!pool) return res.status(400).json({ error: 'Not connected' });

  try {
    const schema = req.query.schema || 'public';
    const format = req.query.format || 'json';

    const result = await pool.query(`SELECT * FROM "${schema}"."${req.params.name}"`);

    if (format === 'csv') {
      if (result.rows.length === 0) {
        return res.send('');
      }
      const headers = Object.keys(result.rows[0]);
      const csv = [
        headers.join(','),
        ...result.rows.map(row =>
          headers.map(h => {
            const val = row[h];
            if (val === null) return '';
            if (typeof val === 'string' && (val.includes(',') || val.includes('"') || val.includes('\n'))) {
              return `"${val.replace(/"/g, '""')}"`;
            }
            return val;
          }).join(',')
        )
      ].join('\n');

      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename="${req.params.name}.csv"`);
      res.send(csv);
    } else {
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Content-Disposition', `attachment; filename="${req.params.name}.json"`);
      res.json(result.rows);
    }
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Database stats
app.get('/api/stats', async (req, res) => {
  if (!pool) return res.status(400).json({ error: 'Not connected' });

  try {
    const stats = await pool.query(`
      SELECT 
        pg_database.datname as database,
        pg_size_pretty(pg_database_size(pg_database.datname)) as size
      FROM pg_database
      WHERE pg_database.datname = current_database()
    `);

    const tableCount = await pool.query(`
      SELECT count(*) as count 
      FROM information_schema.tables 
      WHERE table_schema NOT IN ('pg_catalog', 'information_schema')
    `);

    res.json({
      database: stats.rows[0]?.database,
      size: stats.rows[0]?.size,
      tableCount: parseInt(tableCount.rows[0]?.count || 0)
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`🚀 PostgreSQL Manager running on http://localhost:${PORT}`);
});
