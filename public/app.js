// ================================
// PostgreSQL Manager - Frontend App
// ================================

const API_BASE = '';

// State
const state = {
    connected: false,
    currentSchema: 'public',
    currentTable: null,
    tables: [],
    structure: [],
    data: [],
    pagination: { page: 1, limit: 50, total: 0, pages: 1 },
    orderBy: null,
    orderDir: 'asc',
    editingRow: null,
    isNewRow: false
};

// ================================
// DOM Elements
// ================================
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

// Sidebar
const statusDot = $('#status-dot');
const connectionText = $('#connection-text');
const btnConnect = $('#btn-connect');
const statsCard = $('#stats-card');
const schemaSelector = $('#schema-selector');
const schemaSelect = $('#schema-select');
const tablesSection = $('#tables-section');
const tablesList = $('#tables-list');
const btnRefreshTables = $('#btn-refresh-tables');

// Header
const pageTitle = $('#page-title');
const pageSubtitle = $('#page-subtitle');
const btnExport = $('#btn-export');

// Views
const navItems = $$('.nav-item');
const views = $$('.view');

// Data View
const welcomeScreen = $('#welcome-screen');
const dataContainer = $('#data-container');
const structureBody = $('#structure-body');
const dataHead = $('#data-head');
const dataBody = $('#data-body');
const rowCount = $('#row-count');
const pagination = $('#pagination');
const pageInfo = $('#page-info');
const btnPrev = $('#btn-prev');
const btnNext = $('#btn-next');
const btnAddRow = $('#btn-add-row');

// Query View
const sqlEditor = $('#sql-editor');
const btnRunQuery = $('#btn-run-query');
const queryResultsHead = $('#query-results-head');
const queryResultsBody = $('#query-results-body');
const queryRowCount = $('#query-row-count');
const queryTime = $('#query-time');
const queryEmpty = $('#query-empty');

// Vector View
const vectorTableSelect = $('#vector-table-select');
const vectorColumnSelect = $('#vector-column-select');
const vectorInput = $('#vector-input');
const vectorLimit = $('#vector-limit');
const btnVectorSearch = $('#btn-vector-search');
const vectorResultsHead = $('#vector-results-head');
const vectorResultsBody = $('#vector-results-body');
const vectorResultCount = $('#vector-result-count');
const vectorEmpty = $('#vector-empty');

// Connection Modal
const modalOverlay = $('#modal-overlay');
const connectionModal = $('#connection-modal');
const btnCloseModal = $('#btn-close-modal');
const btnCancel = $('#btn-cancel');
const btnSubmitConnect = $('#btn-submit-connect');
const connectBtnText = $('#connect-btn-text');
const connectSpinner = $('#connect-spinner');
const connectionError = $('#connection-error');
const tabButtons = $$('.tab');
const tabContents = $$('.tab-content');
const connectionStringInput = $('#connection-string');
const dbHost = $('#db-host');
const dbPort = $('#db-port');
const dbName = $('#db-name');
const dbUser = $('#db-user');
const dbPassword = $('#db-password');

// Edit Modal
const editModalOverlay = $('#edit-modal-overlay');
const editModal = $('#edit-modal');
const editModalTitle = $('#edit-modal-title');
const editModalBody = $('#edit-modal-body');
const btnCloseEditModal = $('#btn-close-edit-modal');
const btnCancelEdit = $('#btn-cancel-edit');
const btnDeleteRow = $('#btn-delete-row');
const btnSaveRow = $('#btn-save-row');

// Toast
const toastContainer = $('#toast-container');

// ================================
// Utilities
// ================================
function showToast(message, type = 'success') {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `<span class="toast-message">${message}</span>`;
    toastContainer.appendChild(toast);

    setTimeout(() => {
        toast.style.animation = 'slideIn 0.3s ease reverse';
        setTimeout(() => toast.remove(), 300);
    }, 4000);
}

async function api(endpoint, options = {}) {
    try {
        const response = await fetch(`${API_BASE}${endpoint}`, {
            headers: { 'Content-Type': 'application/json' },
            ...options,
            body: options.body ? JSON.stringify(options.body) : undefined
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Request failed');
        return data;
    } catch (error) {
        throw error;
    }
}

function formatCellValue(value, type) {
    if (value === null || value === undefined) {
        return '<span class="cell-null">NULL</span>';
    }

    if (typeof value === 'boolean') {
        return `<span class="cell-boolean ${value}">${value}</span>`;
    }

    if (typeof value === 'number') {
        return `<span class="cell-number">${value}</span>`;
    }

    if (Array.isArray(value)) {
        const str = JSON.stringify(value);
        if (str.length > 50) {
            return `<span class="cell-vector" title="${escapeHtml(str)}">${escapeHtml(str.substring(0, 50))}...</span>`;
        }
        return `<span class="cell-vector">${escapeHtml(str)}</span>`;
    }

    if (typeof value === 'object') {
        return `<span class="cell-vector">${escapeHtml(JSON.stringify(value))}</span>`;
    }

    const strValue = String(value);
    if (strValue.length > 100) {
        return `<span title="${escapeHtml(strValue)}">${escapeHtml(strValue.substring(0, 100))}...</span>`;
    }

    return escapeHtml(strValue);
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// ================================
// Connection
// ================================
function openConnectionModal() {
    modalOverlay.classList.add('active');
    connectionError.classList.add('hidden');
}

function closeConnectionModal() {
    modalOverlay.classList.remove('active');
}

async function connect() {
    const activeTab = $('.tab.active').dataset.tab;

    let connectionData = {};

    if (activeTab === 'connection-string') {
        const connectionString = connectionStringInput.value.trim();
        if (!connectionString) {
            connectionError.textContent = 'Please enter a connection string';
            connectionError.classList.remove('hidden');
            return;
        }
        connectionData = { connectionString };
    } else {
        const host = dbHost.value.trim();
        const database = dbName.value.trim();
        const user = dbUser.value.trim();
        const password = dbPassword.value;
        const port = parseInt(dbPort.value) || 5432;

        if (!host || !database || !user) {
            connectionError.textContent = 'Please fill in all required fields';
            connectionError.classList.remove('hidden');
            return;
        }

        connectionData = { host, port, database, user, password };
    }

    // Show loading
    connectBtnText.textContent = 'Connecting...';
    connectSpinner.classList.remove('hidden');
    btnSubmitConnect.disabled = true;
    connectionError.classList.add('hidden');

    try {
        const result = await api('/api/connect', {
            method: 'POST',
            body: connectionData
        });

        state.connected = true;
        updateConnectionUI(true, result.version);
        closeConnectionModal();
        await loadSchemas();
        await loadTables();
        await loadStats();
        showToast('Connected successfully!');
    } catch (error) {
        connectionError.textContent = error.message;
        connectionError.classList.remove('hidden');
    } finally {
        connectBtnText.textContent = 'Connect';
        connectSpinner.classList.add('hidden');
        btnSubmitConnect.disabled = false;
    }
}

async function disconnect() {
    try {
        await api('/api/disconnect', { method: 'POST' });
        state.connected = false;
        state.currentTable = null;
        state.tables = [];
        updateConnectionUI(false);
        showToast('Disconnected');
    } catch (error) {
        showToast(error.message, 'error');
    }
}

function updateConnectionUI(connected, version = '') {
    statusDot.classList.toggle('connected', connected);

    if (connected) {
        connectionText.textContent = 'Connected';
        btnConnect.textContent = 'Disconnect';
        btnConnect.onclick = disconnect;
        statsCard.classList.remove('hidden');
        schemaSelector.classList.remove('hidden');
        tablesSection.classList.remove('hidden');
        welcomeScreen.classList.add('hidden');
        dataContainer.classList.add('hidden');
        pageSubtitle.textContent = version ? version.split(' ')[0] + ' ' + version.split(' ')[1] : 'Connected';
    } else {
        connectionText.textContent = 'Not connected';
        btnConnect.textContent = 'Connect';
        btnConnect.onclick = openConnectionModal;
        statsCard.classList.add('hidden');
        schemaSelector.classList.add('hidden');
        tablesSection.classList.add('hidden');
        tablesList.innerHTML = '';
        welcomeScreen.classList.remove('hidden');
        dataContainer.classList.add('hidden');
        pageTitle.textContent = 'PostgreSQL Manager';
        pageSubtitle.textContent = 'Connect to your database to get started';
        btnExport.classList.add('hidden');
    }
}

// ================================
// Data Loading
// ================================
async function loadStats() {
    try {
        const stats = await api('/api/stats');
        $('#stat-database').textContent = stats.database || '-';
        $('#stat-size').textContent = stats.size || '-';
        $('#stat-tables').textContent = stats.tableCount || '0';
    } catch (error) {
        console.error('Failed to load stats:', error);
    }
}

async function loadSchemas() {
    try {
        const schemas = await api('/api/schemas');
        schemaSelect.innerHTML = schemas.map(s =>
            `<option value="${s.schema_name}">${s.schema_name}</option>`
        ).join('');
        state.currentSchema = schemaSelect.value || 'public';
    } catch (error) {
        console.error('Failed to load schemas:', error);
    }
}

async function loadTables() {
    if (!state.connected) return;

    try {
        const tables = await api(`/api/tables?schema=${state.currentSchema}`);
        state.tables = tables;

        tablesList.innerHTML = tables.map(t => `
      <div class="table-item" data-table="${t.table_name}">
        <div class="table-item-icon">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <rect x="3" y="3" width="18" height="18" rx="2"/>
            <path d="M3 9h18M9 21V9"/>
          </svg>
        </div>
        <div class="table-item-info">
          <div class="table-item-name">${t.table_name}</div>
          <div class="table-item-meta">
            <span>${t.column_count} cols</span>
            <span>${t.size}</span>
          </div>
        </div>
      </div>
    `).join('');

        // Add click handlers
        $$('.table-item').forEach(item => {
            item.addEventListener('click', () => selectTable(item.dataset.table));
        });

        // Load vector columns for vector search
        loadVectorColumns();
    } catch (error) {
        showToast('Failed to load tables: ' + error.message, 'error');
    }
}

async function selectTable(tableName) {
    state.currentTable = tableName;
    state.pagination.page = 1;
    state.orderBy = null;
    state.orderDir = 'asc';

    // Update UI
    $$('.table-item').forEach(item => {
        item.classList.toggle('active', item.dataset.table === tableName);
    });

    pageTitle.textContent = tableName;
    pageSubtitle.textContent = state.currentSchema;
    btnExport.classList.remove('hidden');
    welcomeScreen.classList.add('hidden');
    dataContainer.classList.remove('hidden');

    // Switch to data view
    switchView('data');

    // Load structure and data
    await Promise.all([
        loadTableStructure(),
        loadTableData()
    ]);
}

async function loadTableStructure() {
    if (!state.currentTable) return;

    try {
        const structure = await api(`/api/tables/${state.currentTable}/structure?schema=${state.currentSchema}`);
        state.structure = structure;

        structureBody.innerHTML = structure.map(col => `
      <tr>
        <td>${col.column_name}</td>
        <td>${col.udt_name}${col.character_maximum_length ? `(${col.character_maximum_length})` : ''}</td>
        <td>${col.is_nullable === 'YES' ? 'Yes' : 'No'}</td>
        <td>${col.column_default || '-'}</td>
        <td>${col.is_primary_key ? '<span class="key-badge">PK</span>' : '-'}</td>
      </tr>
    `).join('');
    } catch (error) {
        showToast('Failed to load structure: ' + error.message, 'error');
    }
}

async function loadTableData() {
    if (!state.currentTable) return;

    try {
        let url = `/api/tables/${state.currentTable}/data?schema=${state.currentSchema}&page=${state.pagination.page}&limit=${state.pagination.limit}`;
        if (state.orderBy) {
            url += `&orderBy=${state.orderBy}&orderDir=${state.orderDir}`;
        }

        const result = await api(url);
        state.data = result.data;
        state.pagination = {
            page: result.page,
            limit: result.limit,
            total: result.total,
            pages: result.pages
        };

        renderDataTable();
        updatePagination();
    } catch (error) {
        showToast('Failed to load data: ' + error.message, 'error');
    }
}

function renderDataTable() {
    if (state.data.length === 0) {
        dataHead.innerHTML = '';
        dataBody.innerHTML = '<tr><td colspan="100" style="text-align: center; padding: 40px; color: var(--text-muted);">No data</td></tr>';
        rowCount.textContent = '0 rows';
        return;
    }

    const columns = Object.keys(state.data[0]);

    // Header
    dataHead.innerHTML = `<tr>${columns.map(col => {
        const sortClass = state.orderBy === col ? (state.orderDir === 'asc' ? '↑' : '↓') : '';
        return `<th class="sortable" data-column="${col}">${col} ${sortClass}</th>`;
    }).join('')}</tr>`;

    // Body
    dataBody.innerHTML = state.data.map((row, idx) => `
    <tr data-row-index="${idx}">
      ${columns.map(col => `<td>${formatCellValue(row[col])}</td>`).join('')}
    </tr>
  `).join('');

    rowCount.textContent = `${state.pagination.total} rows`;

    // Add sort handlers
    $$('.sortable').forEach(th => {
        th.addEventListener('click', () => sortByColumn(th.dataset.column));
    });

    // Add row click handlers
    $$('#data-body tr').forEach(tr => {
        tr.addEventListener('dblclick', () => openEditModal(parseInt(tr.dataset.rowIndex)));
    });
}

function sortByColumn(column) {
    if (state.orderBy === column) {
        state.orderDir = state.orderDir === 'asc' ? 'desc' : 'asc';
    } else {
        state.orderBy = column;
        state.orderDir = 'asc';
    }
    loadTableData();
}

function updatePagination() {
    const { page, pages, total } = state.pagination;
    pageInfo.textContent = `Page ${page} of ${pages}`;
    btnPrev.disabled = page <= 1;
    btnNext.disabled = page >= pages;
}

// ================================
// CRUD Operations
// ================================
function openEditModal(rowIndex, isNew = false) {
    state.editingRow = isNew ? null : state.data[rowIndex];
    state.isNewRow = isNew;

    editModalTitle.textContent = isNew ? 'Add New Row' : 'Edit Row';
    btnDeleteRow.classList.toggle('hidden', isNew);

    // Generate form fields
    const fields = state.structure.map(col => {
        const value = isNew ? '' : (state.editingRow[col.column_name] ?? '');
        const displayValue = typeof value === 'object' ? JSON.stringify(value) : value;

        return `
      <div class="form-group">
        <label>${col.column_name} <span style="color: var(--text-muted); font-weight: normal;">(${col.udt_name})</span></label>
        <input type="text" class="form-input" 
               data-column="${col.column_name}" 
               data-is-pk="${col.is_primary_key}"
               value="${escapeHtml(String(displayValue))}"
               ${col.is_primary_key && !isNew ? 'readonly' : ''}>
      </div>
    `;
    }).join('');

    editModalBody.innerHTML = fields;
    editModalOverlay.classList.add('active');
}

function closeEditModal() {
    editModalOverlay.classList.remove('active');
    state.editingRow = null;
    state.isNewRow = false;
}

async function saveRow() {
    const inputs = editModalBody.querySelectorAll('input');
    const data = {};
    const where = {};

    inputs.forEach(input => {
        const col = input.dataset.column;
        let value = input.value;

        // Try to parse JSON for complex types
        if (value.startsWith('[') || value.startsWith('{')) {
            try { value = JSON.parse(value); } catch (e) { }
        }

        // Convert empty strings to null
        if (value === '') value = null;

        data[col] = value;

        if (input.dataset.isPk === 'true' && !state.isNewRow) {
            where[col] = state.editingRow[col];
        }
    });

    try {
        if (state.isNewRow) {
            await api(`/api/tables/${state.currentTable}/insert?schema=${state.currentSchema}`, {
                method: 'POST',
                body: { data }
            });
            showToast('Row inserted successfully');
        } else {
            await api(`/api/tables/${state.currentTable}/update?schema=${state.currentSchema}`, {
                method: 'PUT',
                body: { data, where }
            });
            showToast('Row updated successfully');
        }

        closeEditModal();
        await loadTableData();
    } catch (error) {
        showToast('Failed to save: ' + error.message, 'error');
    }
}

async function deleteRow() {
    if (!confirm('Are you sure you want to delete this row?')) return;

    const where = {};
    state.structure.forEach(col => {
        if (col.is_primary_key) {
            where[col.column_name] = state.editingRow[col.column_name];
        }
    });

    // If no primary key, use all columns
    if (Object.keys(where).length === 0) {
        Object.keys(state.editingRow).forEach(col => {
            where[col] = state.editingRow[col];
        });
    }

    try {
        await api(`/api/tables/${state.currentTable}/delete?schema=${state.currentSchema}`, {
            method: 'DELETE',
            body: { where }
        });
        showToast('Row deleted successfully');
        closeEditModal();
        await loadTableData();
    } catch (error) {
        showToast('Failed to delete: ' + error.message, 'error');
    }
}

// ================================
// SQL Query
// ================================
async function runQuery() {
    const sql = sqlEditor.value.trim();
    if (!sql) {
        showToast('Please enter a SQL query', 'warning');
        return;
    }

    queryEmpty.classList.add('hidden');
    queryResultsHead.innerHTML = '<tr><th>Running...</th></tr>';
    queryResultsBody.innerHTML = '';
    queryRowCount.textContent = '-';
    queryTime.textContent = '';

    try {
        const result = await api('/api/query', {
            method: 'POST',
            body: { sql }
        });

        queryTime.textContent = `${result.duration}ms`;

        if (result.rows && result.rows.length > 0) {
            const columns = Object.keys(result.rows[0]);

            queryResultsHead.innerHTML = `<tr>${columns.map(col => `<th>${col}</th>`).join('')}</tr>`;
            queryResultsBody.innerHTML = result.rows.map(row =>
                `<tr>${columns.map(col => `<td>${formatCellValue(row[col])}</td>`).join('')}</tr>`
            ).join('');

            queryRowCount.textContent = `${result.rowCount} rows`;
        } else {
            queryResultsHead.innerHTML = '';
            queryResultsBody.innerHTML = '';
            queryRowCount.textContent = `${result.rowCount || 0} rows affected`;
            queryEmpty.classList.remove('hidden');
            queryEmpty.querySelector('p').textContent = result.rowCount ? `${result.rowCount} rows affected` : 'Query executed (no results)';
        }
    } catch (error) {
        queryResultsHead.innerHTML = '';
        queryResultsBody.innerHTML = '';
        queryEmpty.classList.remove('hidden');
        queryEmpty.querySelector('p').textContent = error.message;
        showToast('Query failed: ' + error.message, 'error');
    }
}

// ================================
// Vector Search
// ================================
async function loadVectorColumns() {
    try {
        const columns = await api('/api/vector-columns');

        // Populate table select with unique tables
        const tables = [...new Set(columns.map(c => `${c.table_schema}.${c.table_name}`))];
        vectorTableSelect.innerHTML = '<option value="">Select a table...</option>' +
            tables.map(t => `<option value="${t}">${t}</option>`).join('');

        // Store column info for later
        vectorTableSelect.dataset.columns = JSON.stringify(columns);
    } catch (error) {
        console.error('Failed to load vector columns:', error);
    }
}

function updateVectorColumnSelect() {
    const selectedTable = vectorTableSelect.value;
    if (!selectedTable) {
        vectorColumnSelect.innerHTML = '<option value="">Select a column...</option>';
        return;
    }

    const [schema, table] = selectedTable.split('.');
    const columns = JSON.parse(vectorTableSelect.dataset.columns || '[]');
    const tableColumns = columns.filter(c => c.table_schema === schema && c.table_name === table);

    vectorColumnSelect.innerHTML = '<option value="">Select a column...</option>' +
        tableColumns.map(c => `<option value="${c.column_name}">${c.column_name}</option>`).join('');
}

async function vectorSearch() {
    const tableValue = vectorTableSelect.value;
    const column = vectorColumnSelect.value;
    const vectorStr = vectorInput.value.trim();
    const limit = parseInt(vectorLimit.value) || 10;

    if (!tableValue || !column || !vectorStr) {
        showToast('Please fill in all fields', 'warning');
        return;
    }

    const [schema, table] = tableValue.split('.');

    // Parse vector
    let queryVector;
    try {
        queryVector = vectorStr.split(',').map(v => parseFloat(v.trim()));
        if (queryVector.some(isNaN)) throw new Error('Invalid number');
    } catch (e) {
        showToast('Invalid vector format. Use comma-separated numbers.', 'error');
        return;
    }

    vectorEmpty.classList.add('hidden');

    try {
        const result = await api('/api/vector-search', {
            method: 'POST',
            body: { table, vectorColumn: column, queryVector, limit, schema }
        });

        if (result.rows && result.rows.length > 0) {
            const columns = Object.keys(result.rows[0]);

            vectorResultsHead.innerHTML = `<tr>${columns.map(col => `<th>${col}</th>`).join('')}</tr>`;
            vectorResultsBody.innerHTML = result.rows.map(row =>
                `<tr>${columns.map(col => `<td>${formatCellValue(row[col])}</td>`).join('')}</tr>`
            ).join('');

            vectorResultCount.textContent = `${result.rows.length} results`;
        } else {
            vectorResultsHead.innerHTML = '';
            vectorResultsBody.innerHTML = '';
            vectorResultCount.textContent = '0 results';
            vectorEmpty.classList.remove('hidden');
        }
    } catch (error) {
        showToast('Vector search failed: ' + error.message, 'error');
        vectorEmpty.classList.remove('hidden');
        vectorEmpty.querySelector('p').textContent = error.message;
    }
}

// ================================
// Export
// ================================
function exportData(format) {
    if (!state.currentTable) return;
    window.open(`/api/export/${state.currentTable}?schema=${state.currentSchema}&format=${format}`, '_blank');
}

// ================================
// View Navigation
// ================================
function switchView(viewName) {
    navItems.forEach(item => {
        item.classList.toggle('active', item.dataset.view === viewName);
    });

    views.forEach(view => {
        view.classList.toggle('active', view.id === `view-${viewName}`);
    });
}

// ================================
// Event Listeners
// ================================
// Connection Modal
btnConnect.addEventListener('click', openConnectionModal);
$('#btn-welcome-connect').addEventListener('click', openConnectionModal);
btnCloseModal.addEventListener('click', closeConnectionModal);
btnCancel.addEventListener('click', closeConnectionModal);
btnSubmitConnect.addEventListener('click', connect);
modalOverlay.addEventListener('click', (e) => {
    if (e.target === modalOverlay) closeConnectionModal();
});

// Tabs
tabButtons.forEach(tab => {
    tab.addEventListener('click', () => {
        tabButtons.forEach(t => t.classList.remove('active'));
        tabContents.forEach(c => c.classList.remove('active'));
        tab.classList.add('active');
        $(`#tab-${tab.dataset.tab}`).classList.add('active');
    });
});

// Schema change
schemaSelect.addEventListener('change', () => {
    state.currentSchema = schemaSelect.value;
    loadTables();
});

// Refresh tables
btnRefreshTables.addEventListener('click', loadTables);

// Navigation
navItems.forEach(item => {
    item.addEventListener('click', () => switchView(item.dataset.view));
});

// Pagination
btnPrev.addEventListener('click', () => {
    if (state.pagination.page > 1) {
        state.pagination.page--;
        loadTableData();
    }
});

btnNext.addEventListener('click', () => {
    if (state.pagination.page < state.pagination.pages) {
        state.pagination.page++;
        loadTableData();
    }
});

// Add row
btnAddRow.addEventListener('click', () => openEditModal(null, true));

// Edit modal
btnCloseEditModal.addEventListener('click', closeEditModal);
btnCancelEdit.addEventListener('click', closeEditModal);
btnSaveRow.addEventListener('click', saveRow);
btnDeleteRow.addEventListener('click', deleteRow);
editModalOverlay.addEventListener('click', (e) => {
    if (e.target === editModalOverlay) closeEditModal();
});

// Query
btnRunQuery.addEventListener('click', runQuery);
sqlEditor.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        runQuery();
    }
});

// Vector search
vectorTableSelect.addEventListener('change', updateVectorColumnSelect);
btnVectorSearch.addEventListener('click', vectorSearch);

// Export
btnExport.addEventListener('click', () => {
    const menu = document.createElement('div');
    menu.className = 'export-menu';
    menu.style.cssText = `
    position: absolute;
    top: 100%;
    right: 0;
    background: var(--bg-elevated);
    border: 1px solid var(--border-color);
    border-radius: var(--border-radius-sm);
    padding: 8px 0;
    z-index: 100;
    min-width: 120px;
    box-shadow: var(--shadow-md);
  `;
    menu.innerHTML = `
    <button class="export-option" data-format="json" style="
      display: block;
      width: 100%;
      padding: 10px 16px;
      text-align: left;
      background: none;
      border: none;
      color: var(--text-primary);
      cursor: pointer;
      font-size: 13px;
    ">Export JSON</button>
    <button class="export-option" data-format="csv" style="
      display: block;
      width: 100%;
      padding: 10px 16px;
      text-align: left;
      background: none;
      border: none;
      color: var(--text-primary);
      cursor: pointer;
      font-size: 13px;
    ">Export CSV</button>
  `;

    btnExport.style.position = 'relative';
    btnExport.appendChild(menu);

    menu.querySelectorAll('.export-option').forEach(opt => {
        opt.addEventListener('click', () => {
            exportData(opt.dataset.format);
            menu.remove();
        });
        opt.addEventListener('mouseover', () => {
            opt.style.background = 'var(--bg-hover)';
        });
        opt.addEventListener('mouseout', () => {
            opt.style.background = 'none';
        });
    });

    setTimeout(() => {
        document.addEventListener('click', function handler(e) {
            if (!menu.contains(e.target)) {
                menu.remove();
                document.removeEventListener('click', handler);
            }
        });
    }, 0);
});

// Keyboard shortcuts
document.addEventListener('keydown', (e) => {
    // Escape to close modals
    if (e.key === 'Escape') {
        closeConnectionModal();
        closeEditModal();
    }
});

// ================================
// Initialize
// ================================
updateConnectionUI(false);

// ================================
// Sidebar Resize
// ================================
const sidebar = $('#sidebar');
const sidebarResize = $('#sidebar-resize');
const toggleSidebar = $('#toggle-sidebar');

let isResizing = false;
let startX = 0;
let startWidth = 0;

sidebarResize.addEventListener('mousedown', (e) => {
    isResizing = true;
    startX = e.clientX;
    startWidth = sidebar.offsetWidth;
    sidebarResize.classList.add('active');
    document.body.style.cursor = 'ew-resize';
    document.body.style.userSelect = 'none';
});

document.addEventListener('mousemove', (e) => {
    if (!isResizing) return;

    const diff = e.clientX - startX;
    const newWidth = Math.max(200, Math.min(500, startWidth + diff));
    sidebar.style.width = `${newWidth}px`;
});

document.addEventListener('mouseup', () => {
    if (isResizing) {
        isResizing = false;
        sidebarResize.classList.remove('active');
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
        // Save preference
        localStorage.setItem('sidebarWidth', sidebar.style.width);
    }
});

// Toggle sidebar collapse
toggleSidebar.addEventListener('click', () => {
    sidebar.classList.toggle('collapsed');
    localStorage.setItem('sidebarCollapsed', sidebar.classList.contains('collapsed'));
});

// Restore sidebar preferences
const savedWidth = localStorage.getItem('sidebarWidth');
const savedCollapsed = localStorage.getItem('sidebarCollapsed');

if (savedWidth && !savedCollapsed) {
    sidebar.style.width = savedWidth;
}
if (savedCollapsed === 'true') {
    sidebar.classList.add('collapsed');
}
