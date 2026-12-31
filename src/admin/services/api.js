// CraftForms API service for admin operations

const { apiUrl, nonce } = window.craftformsAdmin || {};

/**
 * Make an authenticated request to the CraftForms REST API
 * @param {string} endpoint - API endpoint (relative to apiUrl)  
 * @param {Object} params - URL parameters
 * @param {Object} options - Fetch options
 * @returns {Promise<Response>}
 */
export const apiRequest = async (endpoint, params = {}, options = {}) => {
    // Properly construct the full URL
    const baseUrl = apiUrl.endsWith('/') ? apiUrl : apiUrl + '/';
    const fullUrl = baseUrl + endpoint;
    const url = new URL(fullUrl);
    
    // Add query parameters
    Object.keys(params).forEach(key => {
        if (params[key] !== undefined && params[key] !== null) {
            url.searchParams.append(key, params[key]);
        }
    });
    const defaultOptions = {
        headers: {
            'Content-Type': 'application/json',
            'X-WP-Nonce': nonce,
        },
    };

    const mergedOptions = {
        ...defaultOptions,
        ...options,
        headers: {
            ...defaultOptions.headers,
            ...(options.headers || {}),
        },
    };

    const response = await fetch(url.toString(), mergedOptions);
    
    if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.message || `HTTP ${response.status}: ${response.statusText}`);
    }
    
    return response;
};

/**
 * API service for forms management
 */
export const formsAPI = {
    /**
     * Get paginated forms
     * @param {Object} params - Query parameters
     * @param {number} params.page - Page number
     * @param {number} params.per_page - Items per page
     * @param {string} params.status - Filter by status ('publish', 'draft', 'any')
     * @param {string} params.search - Filter by form name
     * @returns {Promise<{data: Array, total: number, totalPages: number}>}
     */
    async getForms({ page = 1, per_page = 10, status = 'any', search = '' } = {}) {
        const queryParams = {
            page: page.toString(),
            per_page: per_page.toString(),
        };

        if (status !== 'any') {
            queryParams.status = status;
        }
        if (search) {
            queryParams.search = search;
        }

        const response = await apiRequest('forms', queryParams);
        const data = await response.json();
        
        // Get pagination info from headers
        const total = parseInt(response.headers.get('X-WP-Total') || '0');
        const totalPages = parseInt(response.headers.get('X-WP-TotalPages') || '0');

        return {
            data,
            total,
            totalPages,
        };
    },

    /**
     * Get a form's field schema for catalog item reference UI
     * @param {number} id - Form ID
     * @returns {Promise<{fields: Array, smart_variables: Object, formula: string}>}
     */
    async getFormSchema(id) {
        const response = await apiRequest(`forms/${id}/schema`);
        return response.json();
    },

    /**
     * Get external submission info: settings, endpoint URL, fields with validation rules
     * @param {number} id - Form ID
     * @returns {Promise<Object>}
     */
    async getFormExternalInfo(id) {
        const response = await apiRequest(`forms/${id}/external-info`);
        return response.json();
    },

    /**
     * Duplicate a form
     * @param {number} id - Form ID
     * @returns {Promise<Object>}
     */
    async duplicateForm(id) {
        const response = await apiRequest(`forms/${id}/duplicate`, {}, {
            method: 'POST',
        });
        return response.json();
    },

    /**
     * Every page, post and product that shows a form ("Used In"), most recent first
     * @param {number} id - Form ID
     * @returns {Promise<{count: number, posts: Array}>}
     */
    async getFormUsage(id) {
        const response = await apiRequest(`forms/${id}/usage`);
        return response.json();
    },

    /**
     * Delete a form
     * @param {number} id - Form ID
     * @returns {Promise<Object>}
     */
    async deleteForm(id) {
        const response = await apiRequest(`forms/${id}`, {}, {
            method: 'DELETE',
        });
        
        return response.json();
    },
};

/**
 * API service for email templates management
 */
export const emailTemplatesAPI = {
    /**
     * Get paginated email templates
     * @param {Object} params - Query parameters
     * @param {number} params.page - Page number
     * @param {number} params.per_page - Items per page
     * @param {string} params.status - Filter by status ('publish', 'draft', 'any')
     * @returns {Promise<{data: Array, total: number, totalPages: number}>}
     */
    async getTemplates({ page = 1, per_page = 10, status = 'any' } = {}) {
        const queryParams = {
            page: page.toString(),
            per_page: per_page.toString(),
        };

        if (status !== 'any') {
            queryParams.status = status;
        }

        const response = await apiRequest('email-templates', queryParams);
        const data = await response.json();

        // Get pagination info from headers
        const total = parseInt(response.headers.get('X-WP-Total') || '0');
        const totalPages = parseInt(response.headers.get('X-WP-TotalPages') || '0');

        return {
            data,
            total,
            totalPages,
        };
    },

    /**
     * Duplicate an email template
     * @param {number} id - Template ID
     * @returns {Promise<Object>}
     */
    async duplicateTemplate(id) {
        const response = await apiRequest(`email-templates/${id}/duplicate`, {}, {
            method: 'POST',
        });
        return response.json();
    },

    /**
     * Delete an email template
     * @param {number} id - Template ID
     * @returns {Promise<Object>}
     */
    async deleteTemplate(id) {
        const response = await apiRequest(`email-templates/${id}`, {}, {
            method: 'DELETE',
        });

        return response.json();
    },

    /**
     * Import an email template from raw file content
     * @param {string} fileContent - Raw .html file content
     * @returns {Promise<Object>} { id, editUrl }
     */
    async importTemplate(fileContent) {
        const response = await apiRequest('import/email-template', {}, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain' },
            body: fileContent,
        });

        return response.json();
    },
};

/**
 * API service for PDF templates management
 */
export const pdfTemplatesAPI = {
    async getTemplates({ page = 1, per_page = 100, status = 'any' } = {}) {
        const queryParams = {
            page: page.toString(),
            per_page: per_page.toString(),
        };
        if (status !== 'any') {
            queryParams.status = status;
        }

        const response = await apiRequest('pdf-templates', queryParams);
        const data = await response.json();
        const total = parseInt(response.headers.get('X-WP-Total') || '0');
        const totalPages = parseInt(response.headers.get('X-WP-TotalPages') || '0');
        return { data, total, totalPages };
    },

    async duplicateTemplate(id) {
        const response = await apiRequest(`pdf-templates/${id}/duplicate`, {}, { method: 'POST' });
        return response.json();
    },

    async deleteTemplate(id) {
        const response = await apiRequest(`pdf-templates/${id}`, {}, { method: 'DELETE' });
        return response.json();
    },

    /**
     * Import a PDF template from raw `.craftpdf.html` file content.
     * @returns {Promise<Object>} { data: { id, editUrl } }
     */
    async importTemplate(fileContent) {
        const response = await apiRequest('import/pdf-template', {}, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain' },
            body: fileContent,
        });
        return response.json();
    },
};

/**
 * API service for form submissions management
 */
export const submissionsAPI = {
    /**
     * Get paginated submissions
     * @param {Object} params - Query parameters
     * @param {number} params.page - Page number
     * @param {number} params.per_page - Items per page
     * @param {string} params.status - Filter by status ('read', 'unread', 'any')
     * @returns {Promise<{data: Array, total: number, totalPages: number}>}
     */
    async getSubmissions({ page = 1, per_page = 10, status = 'any', formId = 0, view = 'full', fields = [], search = '', order = 'desc', filters = [], sort = '', sealed = '' } = {}) {
        const queryParams = {
            page: page.toString(),
            per_page: per_page.toString(),
        };

        if (status !== 'any') {
            queryParams.status = status;
        }
        if (formId) {
            queryParams.form_id = formId.toString();
        }
        if (view !== 'full') {
            queryParams.view = view;
        }
        if (fields.length) {
            queryParams.fields = fields.join(',');
        }
        if (search) {
            queryParams.search = search;
        }
        if (order === 'asc') {
            queryParams.order = 'asc';
        }
        // A picked form's field filters and field sort (Work\Field_Filters).
        if (formId && filters.length) {
            queryParams.filters = JSON.stringify(filters);
        }
        if (formId && sort) {
            queryParams.sort = sort;
        }

        // 'only': the encrypted inbox, for the browser to search.
        if (sealed) {
            queryParams.sealed = sealed;
        }

        const response = await apiRequest('submissions', queryParams);
        const data = await response.json();
        
        // Get pagination info from headers
        const total = parseInt(response.headers.get('X-WP-Total') || '0');
        const totalPages = parseInt(response.headers.get('X-WP-TotalPages') || '0');

        return {
            data,
            total,
            totalPages,
        };
    },

    /**
     * Delete a submission
     * @param {number} id - Submission ID
     * @param {Object} options
     * @param {boolean} options.deleteFiles - Also delete its uploaded files now
     * @returns {Promise<Object>}
     */
    async deleteSubmission(id, { deleteFiles = false } = {}) {
        const response = await apiRequest(`submissions/${id}`, deleteFiles ? { delete_files: '1' } : {}, {
            method: 'DELETE',
        });
        
        return response.json();
    },

    /**
     * Get a single submission (deep link)
     * @param {number} id - Submission ID
     * @returns {Promise<Object>}
     */
    async getSubmission(id) {
        const response = await apiRequest(`submissions/${id}`);
        return response.json();
    },

    /**
     * Undo a delete: take a submission out of the trash with its old status.
     * @param {number} id
     * @returns {Promise<Object>}
     */
    async restoreSubmission(id) {
        const response = await apiRequest(`submissions/${id}/restore`, {}, { method: 'POST' });
        return response.json();
    },

    /**
     * The forms that have submissions, with counts ({ id, title, total }).
     * @returns {Promise<Array>}
     */
    async getSubmissionForms() {
        const response = await apiRequest('submissions/forms');
        return response.json();
    },

    /**
     * A form's fields in form order ({ name, label, type, input }).
     * @param {number} formId
     * @returns {Promise<Array>}
     */
    async getSubmissionFormFields(formId) {
        const response = await apiRequest(`submissions/forms/${formId}/fields`);
        const fields = await response.json();
        // Filters by answer wait until older answers are indexed.
        fields.filtersReady = response.headers.get('X-CraftForms-Filters') === '1';
        return fields;
    },

    /**
     * Update submission status
     * @param {number} id - Submission ID
     * @param {string} status - New status ('read' or 'unread')
     * @returns {Promise<Object>}
     */
    async updateStatus(id, status) {
        const response = await apiRequest(`submissions/${id}/status`, {}, {
            method: 'PUT',
            body: JSON.stringify({ status }),
        });

        return response.json();
    },

    /**
     * Export submissions as a CSV file.
     * @param {Object} params - Optional date range (YYYY-MM-DD)
     * @param {string} [params.date_from] - Start date, inclusive
     * @param {string} [params.date_to] - End date, inclusive
     * @param {string[]} [params.statuses] - Statuses to include (unread/read/abandoned; defaults to unread+read)
     * @returns {Promise<{blob: Blob, filename: string}>}
     */
    async exportSubmissions({ date_from, date_to, statuses, formId = 0, search = '', filters = [], sort = '', order = 'desc', sealed = '', format = '' } = {}) {
        const params = {};
        if (formId && filters.length) params.filters = JSON.stringify(filters);
        if (formId && sort) params.sort = sort;
        if (order === 'asc') params.order = 'asc';
        if (date_from) params.date_from = date_from;
        if (date_to) params.date_to = date_to;
        if (statuses && statuses.length) params.status = statuses.join(',');
        if (formId) params.form_id = formId.toString();
        if (search) params.search = search;

        if (sealed) params.sealed = sealed;
        if (format) params.format = format;

        const response = await apiRequest('submissions/export', params);
        // { headers, rows, filename }: the browser opens encrypted answers and writes the file.
        if (format === 'json') return response.json();
        const blob = await response.blob();

        const disposition = response.headers.get('Content-Disposition') || '';
        const match = disposition.match(/filename="?([^"]+)"?/);
        const filename = match ? match[1] : 'craftforms-submissions.csv';

        return { blob, filename };
    },
};

/**
 * API service for email logs management
 */
export const emailLogsAPI = {
    /**
     * Get paginated email logs
     * @param {Object} params - Query parameters
     * @param {number} params.page - Page number
     * @param {number} params.per_page - Items per page
     * @param {string} params.status - Filter by status ('success', 'fail', 'any')
     * @returns {Promise<{data: Array, total: number, totalPages: number}>}
     */
    async getEmailLogs({ page = 1, per_page = 10, status = 'any', search = '' } = {}) {
        const queryParams = {
            page: page.toString(),
            per_page: per_page.toString(),
        };

        if (status !== 'any') {
            queryParams.status = status;
        }
        if (search) {
            queryParams.search = search;
        }

        const response = await apiRequest('email-logs', queryParams);
        const data = await response.json();

        // Get pagination info from headers
        const total = parseInt(response.headers.get('X-WP-Total') || '0');
        const totalPages = parseInt(response.headers.get('X-WP-TotalPages') || '0');

        return {
            data,
            total,
            totalPages,
        };
    },

    /**
     * Delete an email log
     * @param {number} id - Email log ID
     * @returns {Promise<Object>}
     */
    async deleteEmailLog(id) {
        const response = await apiRequest(`email-logs/${id}`, {}, {
            method: 'DELETE',
        });

        return response.json();
    },

    /**
     * Send a logged email again (2.5.3).
     * @param {number} id
     * @param {string} [to] Another address; empty for the original recipient.
     * @returns {Promise<{resent: boolean, log: Object}>}
     */
    async resendEmailLog(id, to = '') {
        const response = await apiRequest(`email-logs/${id}/resend`, {}, {
            method: 'POST',
            body: JSON.stringify({ to }),
        });

        return response.json();
    },
};

/**
 * API service for SMTP servers management
 */
export const smtpServersAPI = {
    /**
     * Get paginated SMTP servers
     * @param {Object} params - Query parameters
     * @param {number} params.page - Page number
     * @param {number} params.per_page - Items per page
     * @returns {Promise<{data: Array, total: number, totalPages: number}>}
     */
    async getServers({ page = 1, per_page = 10 } = {}) {
        const queryParams = {
            page: page.toString(),
            per_page: per_page.toString(),
        };

        const response = await apiRequest('smtp-servers', queryParams);
        const data = await response.json();

        // Get pagination info from headers
        const total = parseInt(response.headers.get('X-WP-Total') || '0');
        const totalPages = parseInt(response.headers.get('X-WP-TotalPages') || '0');

        return {
            data,
            total,
            totalPages,
        };
    },

    /**
     * Get a single SMTP server
     * @param {number} id - SMTP server ID
     * @returns {Promise<Object>}
     */
    async getServer(id) {
        const response = await apiRequest(`smtp-servers/${id}`);
        return response.json();
    },

    /**
     * Create a new SMTP server
     * @param {Object} serverData - Server data
     * @returns {Promise<Object>}
     */
    async createServer(serverData) {
        const response = await apiRequest('smtp-servers', {}, {
            method: 'POST',
            body: JSON.stringify(serverData),
        });

        return response.json();
    },

    /**
     * Update an existing SMTP server
     * @param {number} id - SMTP server ID
     * @param {Object} serverData - Server data
     * @returns {Promise<Object>}
     */
    async updateServer(id, serverData) {
        const response = await apiRequest(`smtp-servers/${id}`, {}, {
            method: 'PUT',
            body: JSON.stringify(serverData),
        });

        return response.json();
    },

    /**
     * Delete an SMTP server
     * @param {number} id - SMTP server ID
     * @returns {Promise<Object>}
     */
    async deleteServer(id) {
        const response = await apiRequest(`smtp-servers/${id}`, {}, {
            method: 'DELETE',
        });

        return response.json();
    },
};

/**
 * API service for WP mail testing
 */
export const wpMailTestAPI = {
    async getLastResult() {
        const response = await apiRequest('wp-mail-test');
        return response.json();
    },
    async sendTest(email) {
        const response = await apiRequest('wp-mail-test', {}, {
            method: 'POST',
            body: JSON.stringify({ email }),
        });
        return response.json();
    },
    async confirmCode(code) {
        const response = await apiRequest('wp-mail-test/confirm', {}, {
            method: 'POST',
            body: JSON.stringify({ code }),
        });
        return response.json();
    },
};

export default submissionsAPI;
/**
 * Third-party integrations: connections (Mailchimp, Brevo… accounts) and the
 * activity log. See includes/api/class-integrations-controller.php.
 */
export const integrationsAPI = {
    async getProviders() {
        const response = await apiRequest('integrations/providers');
        return response.json();
    },

    async getConnections() {
        const response = await apiRequest('integration-connections');
        return response.json();
    },

    async createConnection(data) {
        const response = await apiRequest('integration-connections', {}, {
            method: 'POST',
            body: JSON.stringify(data),
        });
        return response.json();
    },

    async updateConnection(id, data) {
        const response = await apiRequest(`integration-connections/${id}`, {}, {
            method: 'PUT',
            body: JSON.stringify(data),
        });
        return response.json();
    },

    async deleteConnection(id) {
        const response = await apiRequest(`integration-connections/${id}`, {}, { method: 'DELETE' });
        return response.json();
    },

    async testConnection(id) {
        const response = await apiRequest(`integration-connections/${id}/test`, {}, { method: 'POST' });
        return response.json();
    },

    async getLogs({ page = 1, per_page = 20, status, provider } = {}) {
        const response = await apiRequest('integration-logs', { page, per_page, status, provider });
        const data = await response.json();
        return { data, total: parseInt(response.headers.get('X-WP-Total') || '0', 10) };
    },

    async retryLog(id) {
        const response = await apiRequest(`integration-logs/${id}/retry`, {}, { method: 'POST' });
        return response.json();
    },
};

