"use client";

import { ApiEnvelope, ApiRequestError } from "./onboarding";
import { nativeCrmRequest as apiRequest } from "./native-crm";
import { MODULES_API_BASE_URL, getModulesOrgId, getModulesToken } from "@/lib/sales-engine/modules-transport";


export type ApiRoleBasePath = "/admin" | "/agent";

export type ApiLeadStatus = string;

export type ApiLeadPriority = "high" | "medium" | "low" | "urgent";

export type LeadContact = {
    id?: number;
    name: string;
    email?: string | null;
    phone?: string | null;
    location?: string | null;
    sort_order?: number;
};

export type CrmAssignee = {
    id: number;
    name: string;
    email: string;
    role: "owner" | "admin" | "supervisor" | "agent";
};

export type LeadActor = {
    id: number;
    name: string;
    email: string;
    avatar_url?: string | null;
};

export type LeadNote = {
    id: number;
    lead_id: number;
    company_id: number;
    note: string;
    creator?: LeadActor | null;
    created_at?: string;
    updated_at?: string;
};

export type LeadActivity = {
    id: number;
    lead_id: number;
    company_id: number;
    type: string;
    title?: string | null;
    description?: string | null;
    happened_at?: string | null;
    meta?: Record<string, unknown> | null;
    creator?: LeadActor | null;
    created_at?: string;
    updated_at?: string;
};

export type LeadApiItem = {
    lead_type?: "business" | "individual";
    id: number;
    company_id: number;
    pipeline_id?: number | null;
    company_location_id?: number | null;
    linked_to_map?: boolean;
    created_by_user_id: number;
    assigned_to_user_id?: number | null;
    name: string;
    email?: string | null;
    phone?: string | null;
    location?: string | null;
    contacts?: LeadContact[];
    company_name?: string | null;
    company_email?: string | null;
    website?: string | null;
    position?: string | null;
    profile_urls?: string[] | null;
    source?: string | null;
    status?: ApiLeadStatus | null;
    priority?: ApiLeadPriority | null;
    budget_amount?: number | null;
    budget_currency?: string | null;
    budget?: string | null;
    next_action?: string | null;
    last_interaction?: string | null;
    last_interaction_at?: string | null;
    meta?: Record<string, unknown> | null;
    custom_fields?: LeadCustomFields | null;
    converted_at?: string | null;
    creator?: LeadActor | null;
    assignee?: LeadActor | null;
    pipeline?: {
        id: number;
        name: string;
        currency_code: string;
    } | null;
    notes?: LeadNote[];
    activities?: LeadActivity[];
    latitude?: number | null;
    longitude?: number | null;
    logo_url?: string | null;
    map_url?: string | null;
    primary_interest?: { id: number; name: string } | null;
    interests?: Array<{ id: number; name: string }>;
    channel?: string | null;
    capture_method?: string | null;
    /** Where the lead came from (backend LeadOrigin): the same on every page. */
    origin?: string | null;
    origin_label?: string | null;
    /** The source text an import or a person gave, when it says more (e.g. "Trade Event"). */
    source_detail?: string | null;
    /** False for website, WhatsApp, event, Smart Leads... leads: their source is a fact. */
    source_editable?: boolean;
    score?: number | null;
    last_activity_at?: string | null;
    stage_entered_at?: string | null;
    is_hot?: boolean;
    hot_trigger_reason?: string | null;
    is_inactive?: boolean;
    recovery_status?: "eligible" | "in_progress" | "recovered" | "exhausted" | null;
    created_at?: string;
    updated_at?: string;
};

export type PaginationData = {
    next_page_url: string | null;
    prev_page_url: string | null;
    per_page: number;
    current_page?: number;
    total?: number;
    last_page?: number;
};

export const LEAD_LIST_SORTS = [
    { value: "newest", label: "Newest first" },
    { value: "oldest", label: "Oldest first" },
    { value: "recent_activity", label: "Recent activity" },
    { value: "budget_desc", label: "Budget: high to low" },
    { value: "budget_asc", label: "Budget: low to high" },
    { value: "name_asc", label: "Name: A to Z" },
    { value: "name_desc", label: "Name: Z to A" },
    { value: "priority", label: "Priority: urgent first" },
] as const;

export type LeadListSort = (typeof LEAD_LIST_SORTS)[number]["value"];

export function isLeadListSort(value: string | null | undefined): value is LeadListSort {
    return LEAD_LIST_SORTS.some((option) => option.value === value);
}

export type ListLeadsParams = {
    created_by_user_id?: string;
    created_from?: string;
    created_to?: string;
    industry?: string;
    company_id?: number | string;
    status?: ApiLeadStatus;
    priority?: ApiLeadPriority;
    pipeline_id?: number | string;
    source?: string;
    search?: string;
    assigned_to_user_id?: number | string;
    per_page?: number;
    page?: number;
    uncategorized?: boolean;
    /** b2b_market_entry | membership | paid_programmes */
    engine?: string;
    /** Only hot leads (flagged hot, or score 80+). */
    hot?: boolean;
    /** ISO date: leads that really arrived on/after this date. */
    acquired_from?: string;
    /** Stage slug: leads in that open stage or a later one (CRM Analytics funnel bars). */
    reached?: string;
    /** Server-side order: newest | oldest | name_asc | budget_desc | … (default: recently updated). */
    sort?: string;
};

/** The filters shared by the board, the list and the stats. */
export type CrmLeadFilterParams = Pick<
    ListLeadsParams,
    "created_by_user_id" | "created_from" | "created_to" | "industry" | "pipeline_id" | "status" | "sort" | "company_id" | "search" | "source" | "assigned_to_user_id" | "priority" | "engine" | "hot" | "acquired_from" | "reached"
>;

export type CrmBoardStage = {
    status: string;
    name: string;
    color: string;
    /** Every lead in this stage under the filters (not just the loaded cards). */
    count: number;
    /** Sum of budgets in this stage, in British pounds (other currencies converted). */
    value_gbp: number;
    /** First page of cards; more via listLeads({ status, page }). */
    items: LeadApiItem[];
};

export type CrmBoardData = {
    total: number;
    per_stage: number;
    stages: CrmBoardStage[];
    uncategorized: number;
};

// Custom lead fields (ported from Factory23).
export type LeadFieldType =
    | "text"
    | "textarea"
    | "number"
    | "date"
    | "select"
    | "multi_select"
    | "checkbox"
    | "url"
    | "phone";

export type LeadFieldStatus = "active" | "pending" | "declined" | "archived";

export type LeadFieldOption = {
    value: string;
    label: string;
};

export type LeadCustomFieldValue = string | number | boolean | string[] | null;

export type LeadCustomFields = Record<string, LeadCustomFieldValue>;

export type LeadFieldUniversalRequestStatus = "pending" | "approved" | "declined" | null;

export type LeadFieldDefinition = {
    id: number;
    company_id: number;
    key: string;
    label: string;
    description?: string | null;
    type: LeadFieldType;
    options: LeadFieldOption[];
    is_required: boolean;
    show_on_create: boolean;
    show_in_list: boolean;
    is_universal: boolean;
    universal_request_status?: LeadFieldUniversalRequestStatus;
    status: LeadFieldStatus;
    sort_order: number;
    created_by_user_id?: number | null;
    created_by?: { id: number; name: string } | null;
    reviewed_by_user_id?: number | null;
    reviewed_at?: string | null;
    decline_reason?: string | null;
    /** Pending universal requests only: leads that already carry this field. */
    usage_count?: number | null;
    created_at?: string;
    updated_at?: string;
};

export type CreateLeadFieldPayload = {
    company_id: number | string;
    label: string;
    type: LeadFieldType;
    description?: string | null;
    options?: Array<string | LeadFieldOption>;
    is_required?: boolean;
    make_universal?: boolean;
    show_on_create?: boolean;
    show_in_list?: boolean;
};

export type UpdateLeadFieldPayload = {
    company_id?: number | string;
    label?: string;
    description?: string | null;
    options?: Array<string | LeadFieldOption>;
    is_required?: boolean;
    is_universal?: boolean;
    show_on_create?: boolean;
    show_in_list?: boolean;
};

export type LeadsListData = {
    items: LeadApiItem[];
    pagination: PaginationData;
};

export type LeadDetailData = {
    lead: LeadApiItem;
};

export type PipelineStage = {
    status: ApiLeadStatus;
    name?: string;
    color?: string;
    count: number;
};

export type PipelineSnapshot = {
    total: number;
    stages: PipelineStage[];
};

export type CreateLeadPayload = {
    company_id: number | string;
    pipeline_id?: number | string;
    name: string;
    email?: string | null;
    phone?: string | null;
    location?: string | null;
    contacts?: LeadContact[];
    company_name?: string | null;
    company_email?: string | null;
    website?: string | null;
    position?: string | null;
    profile_urls?: string[] | null;
    source?: string | null;
    status?: ApiLeadStatus;
    priority?: ApiLeadPriority;
    budget_amount?: number | null;
    budget_currency?: string | null;
    next_action?: string | null;
    last_interaction?: string | null;
    last_interaction_at?: string | null;
    assigned_to_user_id?: number | null;
    meta?: Record<string, unknown> | null;
    custom_fields?: LeadCustomFields | null;
};

export type UpdateLeadPayload = {
    company_id?: number | string;
    pipeline_id?: number | string;
    name?: string;
    email?: string | null;
    phone?: string | null;
    location?: string | null;
    contacts?: LeadContact[];
    company_name?: string | null;
    company_email?: string | null;
    website?: string | null;
    position?: string | null;
    profile_urls?: string[] | null;
    source?: string | null;
    status?: ApiLeadStatus;
    priority?: ApiLeadPriority;
    budget_amount?: number | null;
    budget_currency?: string | null;
    next_action?: string | null;
    last_interaction?: string | null;
    last_interaction_at?: string | null;
    assigned_to_user_id?: number | null;
    converted_at?: string | null;
    primary_interest?: { id: number; name: string } | null;
    interests?: Array<{ id: number; name: string }>;
    channel?: string | null;
    meta?: Record<string, unknown> | null;
    custom_fields?: LeadCustomFields | null;
};

export type AddLeadNotePayload = {
    company_id?: number | string;
    note: string;
};

export type AddLeadActivityPayload = {
    company_id?: number | string;
    type: string;
    title?: string;
    description?: string;
    happened_at?: string;
    meta?: Record<string, unknown> | null;
};

export type CrmPipeline = {
    id: number;
    company_id: number;
    name: string;
    currency_code: string;
    sort_order: number;
    is_default: boolean;
};

export type CrmLabel = {
    id: number;
    company_id: number;
    name: string;
    slug: string;
    color: string;
    sort_order: number;
    is_default: boolean;
};

export type ImportLeadRow = {
    name?: string;
    email?: string;
    phone?: string;
    location?: string;
    company_name?: string;
    company_email?: string;
    website?: string;
    position?: string;
    industry?: string;
    profile_urls?: string | string[];
    source?: string;
    status?: string;
    priority?: ApiLeadPriority;
    budget_amount?: number | string;
    budget_currency?: string;
    custom_fields?: Record<string, string>;
};

/** Resolve display amount from lead budget fields (falls back to legacy meta.value). */
export function resolveLeadBudgetAmount(lead: Pick<LeadApiItem, "budget_amount" | "meta">): number {
    if (typeof lead.budget_amount === "number" && !Number.isNaN(lead.budget_amount)) {
        return lead.budget_amount;
    }
    if (typeof lead.meta?.value === "number" && !Number.isNaN(lead.meta.value)) {
        return lead.meta.value;
    }
    return 0;
}

const BUDGET_SYMBOLS: Record<string, string> = { GBP: "£", USD: "$", EUR: "€", NGN: "₦" };

export function formatLeadBudgetDisplay(
    lead: Pick<LeadApiItem, "budget_amount" | "budget_currency" | "meta" | "pipeline">,
): string {
    const amount = resolveLeadBudgetAmount(lead);
    if (amount <= 0) {
        return "£0";
    }
    const currency = (lead.budget_currency ?? lead.pipeline?.currency_code ?? "GBP").toUpperCase();
    const number = amount.toLocaleString("en-GB", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
    const symbol = BUDGET_SYMBOLS[currency];
    return symbol ? `${symbol}${number}` : `${currency} ${number}`;
}

export type FailedImportRow = {
    row_index: number;
    data: ImportLeadRow;
    errors: string[];
    /** The same problems keyed by field ("email", "custom_fields.region"). */
    field_errors?: Record<string, string>;
    /** Failed on our side, not because of the row's values. */
    server_error?: boolean;
};

export type SkippedImportRow = {
    row_index: number;
    data: ImportLeadRow;
    reason: string;
};

export type DuplicatePolicy = "create" | "skip" | "update";

export type ImportLeadsResult = {
    imported_count: number;
    updated_count: number;
    skipped_count: number;
    failed_rows: FailedImportRow[];
    skipped_rows: SkippedImportRow[];
    /** Leads created or updated by the import (for the same-company merge prompt). */
    imported_lead_ids?: number[];
};

export type ImportPreviewDuplicateRow = {
    row_index: number;
    data: ImportLeadRow;
    existing_lead_id: number;
    existing_lead_name: string;
};

export type ImportPreviewResult = {
    total_rows: number;
    valid_count: number;
    duplicate_count: number;
    error_rows: FailedImportRow[];
    duplicate_rows: ImportPreviewDuplicateRow[];
};

export type ImportLeadsPayload = {
    company_id: number | string;
    pipeline_id: number | string;
    rows: ImportLeadRow[];
    duplicate_policy?: DuplicatePolicy;
    /** Position of this batch in the original file, so row numbers match the file. */
    row_offset?: number;
};

export type ExportLeadsParams = CrmLeadFilterParams & {
    company_id: number | string;
    format?: "csv" | "xlsx";
    search?: string;
    status?: ApiLeadStatus;
    priority?: ApiLeadPriority;
    pipeline_id?: number | string;
    source?: string;
    assigned_to_user_id?: number | string;
    lead_ids?: Array<number | string>;
};

export type AgentUploadOverview = {
    total_uploaded_leads: number;
    top_agent: {
        id: number;
        name: string;
        email: string;
        avatar_url: string | null;
        total_uploads: number;
    } | null;
    recent_leads: Array<{
        id: number;
        name: string;
        status: string;
        source?: string | null;
        created_at?: string | null;
        creator?: LeadActor | null;
    }>;
    source_filter: string;
};

export type CrmDailyTrendPoint = {
    day: string;
    value: number;
    date: string;
};

export type CrmLeadsAnalytics = {
    team_total?: number;
    top_creator?: { id: number; name: string; total: number; avatar_url: string | null } | null;
    total_leads: number;
    week_growth_percent: number;
    week_growth_direction: "up" | "down" | "flat";
    daily_trend: CrmDailyTrendPoint[];
    month_new_leads: number;
    month_label: string;
    highlight_day: string | null;
    /** ⓘ hint texts (backend CrmMetricDefinitions), keyed e.g. "crm.totalLeads". */
    definitions?: Record<string, { what: string; how: string; note: string }>;
};

export type CrmLeadsAnalyticsParams = Pick<ListLeadsParams, "pipeline_id" | "status"> & CrmLeadFilterParams;

function filterQuery(params: CrmLeadFilterParams) {
    return {
        created_by_user_id: params.created_by_user_id,
        created_from: params.created_from,
        created_to: params.created_to,
        industry: params.industry,
        pipeline_id: params.pipeline_id,
        status: params.status,
        sort: params.sort,
        source: params.source,
        search: params.search,
        assigned_to_user_id: params.assigned_to_user_id,
        priority: params.priority,
        engine: params.engine,
        hot: params.hot ? 1 : undefined,
        acquired_from: params.acquired_from,
        reached: params.reached,
    };
}

function buildQuery(params: Record<string, string | number | undefined>) {
    const qs = new URLSearchParams();

    Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined) {
            qs.set(key, String(value));
        }
    });

    const query = qs.toString();
    return query ? `?${query}` : "";
}

function withBase(_basePath: ApiRoleBasePath, path: string) {
    return path;
}

export function listCrmAssignees(
    companyId: number | string,
    token: string,
    basePath: ApiRoleBasePath = "/admin",
): Promise<ApiEnvelope<{ items: CrmAssignee[] }>> {
    const query = buildQuery({ company_id: companyId });

    return apiRequest<{ items: CrmAssignee[] }>({
        method: "GET",
        path: withBase(basePath, `/crm/assignees${query}`),
        token,
    });
}

export function listLeads(
    params: ListLeadsParams,
    token: string,
    basePath: ApiRoleBasePath = "/admin"
): Promise<ApiEnvelope<LeadsListData>> {
    const query = buildQuery({
        ...filterQuery(params),
        company_id: params.company_id,
        status: params.status,
        pipeline_id: params.pipeline_id,
        per_page: params.per_page,
        page: params.page,
        sort: params.sort,
        uncategorized: params.uncategorized ? 1 : undefined,
    });

    return apiRequest<LeadsListData>({
        method: "GET",
        path: withBase(basePath, `/crm/leads${query}`),
        token,
    });
}

export function getCrmLeadsBoard(
    params: CrmLeadFilterParams & { per_stage?: number },
    token: string,
    basePath: ApiRoleBasePath = "/admin",
): Promise<ApiEnvelope<CrmBoardData>> {
    const query = buildQuery({ ...filterQuery(params), company_id: params.company_id, per_stage: params.per_stage });

    return apiRequest<CrmBoardData>({
        method: "GET",
        path: withBase(basePath, `/crm/leads/board${query}`),
        token,
    });
}

export function getLead(
    leadId: number | string,
    params: Pick<ListLeadsParams, "company_id">,
    token: string,
    basePath: ApiRoleBasePath = "/admin"
): Promise<ApiEnvelope<LeadDetailData>> {
    const query = buildQuery({ company_id: params.company_id });

    return apiRequest<LeadDetailData>({
        method: "GET",
        path: withBase(basePath, `/crm/leads/${leadId}${query}`),
        token,
    });
}

export function createLead(
    payload: CreateLeadPayload,
    token: string,
    basePath: ApiRoleBasePath = "/admin"
): Promise<ApiEnvelope<LeadDetailData>> {
    return apiRequest<LeadDetailData>({
        method: "POST",
        path: withBase(basePath, "/crm/leads"),
        body: payload,
        token,
    });
}

export function updateLead(
    leadId: number | string,
    payload: UpdateLeadPayload,
    token: string,
    basePath: ApiRoleBasePath = "/admin"
): Promise<ApiEnvelope<LeadDetailData>> {
    return apiRequest<LeadDetailData>({
        method: "PATCH",
        path: withBase(basePath, `/crm/leads/${leadId}/native`),
        body: payload,
        token,
    });
}

export function deleteLead(
    leadId: number | string,
    companyId: number | string | undefined,
    token: string,
    basePath: ApiRoleBasePath = "/admin"
): Promise<ApiEnvelope<{ deleted_lead_id: number }>> {
    return apiRequest<{ deleted_lead_id: number }>({
        method: "DELETE",
        path: withBase(basePath, `/crm/leads/${leadId}`),
        body: companyId != null ? { company_id: companyId } : undefined,
        token,
    });
}

export function getLeadPipeline(
    params: Pick<ListLeadsParams, "company_id">,
    token: string,
    basePath: ApiRoleBasePath = "/admin"
): Promise<ApiEnvelope<PipelineSnapshot>> {
    const query = buildQuery({ company_id: params.company_id });

    return apiRequest<PipelineSnapshot>({
        method: "GET",
        path: withBase(basePath, `/crm/leads/pipeline${query}`),
        token,
    });
}

export function addLeadNote(
    leadId: number | string,
    payload: AddLeadNotePayload,
    token: string,
    basePath: ApiRoleBasePath = "/admin"
): Promise<ApiEnvelope<{ note: LeadNote }>> {
    return apiRequest<{ note: LeadNote }>({
        method: "POST",
        path: withBase(basePath, `/crm/leads/${leadId}/notes`),
        body: payload,
        token,
    });
}

export function addLeadActivity(
    leadId: number | string,
    payload: AddLeadActivityPayload,
    token: string,
    basePath: ApiRoleBasePath = "/admin"
): Promise<ApiEnvelope<{ activity: LeadActivity }>> {
    return apiRequest<{ activity: LeadActivity }>({
        method: "POST",
        path: withBase(basePath, `/crm/leads/${leadId}/activities`),
        body: payload,
        token,
    });
}

export function listCrmPipelines(
    params: Pick<ListLeadsParams, "company_id">,
    token: string,
    basePath: ApiRoleBasePath = "/admin"
): Promise<ApiEnvelope<{ items: CrmPipeline[] }>> {
    const query = buildQuery({ company_id: params.company_id });
    return apiRequest<{ items: CrmPipeline[] }>({
        method: "GET",
        path: withBase(basePath, `/crm/pipelines${query}`),
        token,
    });
}

export function createCrmPipeline(
    payload: { company_id: number | string; name: string },
    token: string,
    basePath: ApiRoleBasePath = "/admin"
): Promise<ApiEnvelope<{ pipeline: CrmPipeline }>> {
    return apiRequest<{ pipeline: CrmPipeline }>({
        method: "POST",
        path: withBase(basePath, "/crm/pipelines"),
        body: payload,
        token,
    });
}

export function updateCrmPipeline(
    pipelineId: number | string,
    payload: { company_id?: number | string; name?: string; sort_order?: number },
    token: string,
    basePath: ApiRoleBasePath = "/admin"
): Promise<ApiEnvelope<{ pipeline: CrmPipeline }>> {
    return apiRequest<{ pipeline: CrmPipeline }>({
        method: "PATCH",
        path: withBase(basePath, `/crm/pipelines/${pipelineId}`),
        body: payload,
        token,
    });
}

export function deleteCrmPipeline(
    pipelineId: number | string,
    payload: { company_id?: number | string; force?: boolean },
    token: string,
    basePath: ApiRoleBasePath = "/admin"
): Promise<
    ApiEnvelope<{
        deleted_pipeline_id: number;
        reassigned_leads_count: number;
        reassigned_to_pipeline_id?: number | null;
        reassigned_to_pipeline_name?: string | null;
    }>
> {
    return apiRequest<{
        deleted_pipeline_id: number;
        reassigned_leads_count: number;
        reassigned_to_pipeline_id?: number | null;
        reassigned_to_pipeline_name?: string | null;
    }>({
        method: "POST",
        path: withBase(basePath, `/crm/pipelines/${pipelineId}/delete`),
        body: payload,
        token,
    });
}

export type CrmPreferences = {
    preferred_pipeline_id: number | null;
    company_default_pipeline_id: number | null;
    /** Organisation switch (owners/admins): can anyone import leads from a file. */
    bulk_import_enabled?: boolean;
};

export type CrmSettings = {
    bulk_import_enabled: boolean;
};

export function updateCrmSettings(
    payload: { company_id: number | string; bulk_import_enabled?: boolean },
    token: string,
    basePath: ApiRoleBasePath = "/admin"
): Promise<ApiEnvelope<CrmSettings>> {
    return apiRequest<CrmSettings>({
        method: "PUT",
        path: withBase(basePath, "/crm/settings"),
        body: payload,
        token,
    });
}


export function getCrmPreferences(
    params: Pick<ListLeadsParams, "company_id">,
    token: string,
    basePath: ApiRoleBasePath = "/admin"
): Promise<ApiEnvelope<CrmPreferences>> {
    const query = buildQuery({ company_id: params.company_id });
    return apiRequest<CrmPreferences>({
        method: "GET",
        path: withBase(basePath, `/crm/preferences${query}`),
        token,
    });
}

export function setPreferredCrmPipeline(
    payload: { company_id: number | string; pipeline_id: number | string },
    token: string,
    basePath: ApiRoleBasePath = "/admin"
): Promise<ApiEnvelope<CrmPreferences>> {
    return apiRequest<CrmPreferences>({
        method: "PUT",
        path: withBase(basePath, "/crm/preferences/preferred-pipeline"),
        body: payload,
        token,
    });
}

export function setCompanyDefaultCrmPipeline(
    pipelineId: number | string,
    payload: { company_id?: number | string },
    token: string,
    basePath: ApiRoleBasePath = "/admin"
): Promise<ApiEnvelope<{ pipeline: CrmPipeline }>> {
    return apiRequest<{ pipeline: CrmPipeline }>({
        method: "POST",
        path: withBase(basePath, `/crm/pipelines/${pipelineId}/set-default`),
        body: payload,
        token,
    });
}

export function listCrmLabels(
    params: Pick<ListLeadsParams, "company_id">,
    token: string,
    basePath: ApiRoleBasePath = "/admin"
): Promise<ApiEnvelope<{ items: CrmLabel[] }>> {
    const query = buildQuery({ company_id: params.company_id });
    return apiRequest<{ items: CrmLabel[] }>({
        method: "GET",
        path: withBase(basePath, `/crm/labels${query}`),
        token,
    });
}

export function createCrmLabel(
    payload: { company_id: number | string; name: string; color: string },
    token: string,
    basePath: ApiRoleBasePath = "/admin"
): Promise<ApiEnvelope<{ label: CrmLabel }>> {
    return apiRequest<{ label: CrmLabel }>({
        method: "POST",
        path: withBase(basePath, "/crm/labels"),
        body: payload,
        token,
    });
}

export function updateCrmLabel(
    labelId: number | string,
    payload: { company_id?: number | string; name?: string; color?: string },
    token: string,
    basePath: ApiRoleBasePath = "/admin"
): Promise<ApiEnvelope<{ label: CrmLabel }>> {
    return apiRequest<{ label: CrmLabel }>({
        method: "PATCH",
        path: withBase(basePath, `/crm/labels/${labelId}`),
        body: payload,
        token,
    });
}

export function deleteCrmLabel(
    labelId: number | string,
    payload: { company_id?: number | string; force?: boolean },
    token: string,
    basePath: ApiRoleBasePath = "/admin"
): Promise<ApiEnvelope<{ deleted_label_id: number; deleted_leads_count: number; reassigned_to_label_slug?: string | null; reassigned_to_label_name?: string | null }>> {
    return apiRequest<{ deleted_label_id: number; deleted_leads_count: number; reassigned_to_label_slug?: string | null; reassigned_to_label_name?: string | null }>({
        method: "POST",
        path: withBase(basePath, `/crm/labels/${labelId}/delete`),
        body: payload,
        token,
    });
}

export function listLeadFields(
    params: Pick<ListLeadsParams, "company_id">,
    token: string,
    basePath: ApiRoleBasePath = "/admin"
): Promise<ApiEnvelope<{ items: LeadFieldDefinition[] }>> {
    const query = buildQuery({ company_id: params.company_id });
    return apiRequest<{ items: LeadFieldDefinition[] }>({
        method: "GET",
        path: withBase(basePath, `/crm/lead-fields${query}`),
        token,
    });
}

export function createLeadField(
    payload: CreateLeadFieldPayload,
    token: string,
    basePath: ApiRoleBasePath = "/admin"
): Promise<ApiEnvelope<{ field: LeadFieldDefinition }>> {
    return apiRequest<{ field: LeadFieldDefinition }>({
        method: "POST",
        path: withBase(basePath, "/crm/lead-fields"),
        body: payload,
        token,
    });
}

export function updateLeadField(
    fieldId: number | string,
    payload: UpdateLeadFieldPayload,
    token: string,
    basePath: ApiRoleBasePath = "/admin"
): Promise<ApiEnvelope<{ field: LeadFieldDefinition }>> {
    return apiRequest<{ field: LeadFieldDefinition }>({
        method: "PATCH",
        path: withBase(basePath, `/crm/lead-fields/${fieldId}`),
        body: payload,
        token,
    });
}

export function reviewLeadField(
    fieldId: number | string,
    action: "approve" | "decline" | "archive" | "restore",
    payload: { company_id?: number | string; reason?: string },
    token: string,
    basePath: ApiRoleBasePath = "/admin"
): Promise<ApiEnvelope<{ field: LeadFieldDefinition }>> {
    return apiRequest<{ field: LeadFieldDefinition }>({
        method: "POST",
        path: withBase(basePath, `/crm/lead-fields/${fieldId}/${action}`),
        body: payload,
        token,
    });
}

export function deleteLeadField(
    fieldId: number | string,
    payload: { company_id?: number | string },
    token: string,
    basePath: ApiRoleBasePath = "/admin"
): Promise<ApiEnvelope<null>> {
    const query = buildQuery({ company_id: payload.company_id });
    return apiRequest<null>({
        method: "DELETE",
        path: withBase(basePath, `/crm/lead-fields/${fieldId}${query}`),
        token,
    });
}

export function reorderLeadFields(
    payload: { company_id: number | string; ordered_ids: Array<number | string> },
    token: string,
    basePath: ApiRoleBasePath = "/admin"
): Promise<ApiEnvelope<{ items: LeadFieldDefinition[] }>> {
    return apiRequest<{ items: LeadFieldDefinition[] }>({
        method: "POST",
        path: withBase(basePath, "/crm/lead-fields/reorder"),
        body: payload,
        token,
    });
}

export function reorderCrmLabels(
    payload: { company_id: number | string; ordered_label_ids: Array<number | string> },
    token: string,
    basePath: ApiRoleBasePath = "/admin"
): Promise<ApiEnvelope<{ items: CrmLabel[] }>> {
    return apiRequest<{ items: CrmLabel[] }>({
        method: "POST",
        path: withBase(basePath, "/crm/labels/reorder"),
        body: payload,
        token,
    });
}

export function importCrmLeads(
    payload: ImportLeadsPayload,
    token: string,
    basePath: ApiRoleBasePath = "/admin"
): Promise<ApiEnvelope<ImportLeadsResult>> {
    return apiRequest<ImportLeadsResult>({
        method: "POST",
        path: withBase(basePath, "/crm/leads/import"),
        body: payload,
        token,
    });
}

export function previewImportCrmLeads(
    payload: ImportLeadsPayload,
    token: string,
    basePath: ApiRoleBasePath = "/admin"
): Promise<ApiEnvelope<ImportPreviewResult>> {
    return apiRequest<ImportPreviewResult>({
        method: "POST",
        path: withBase(basePath, "/crm/leads/import/preview"),
        body: payload,
        token,
    });
}

export async function downloadCrmLeadsExport(
    params: ExportLeadsParams,
    token: string,
    basePath: ApiRoleBasePath = "/admin"
): Promise<{ blob: Blob; filename: string }> {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
        if (value === undefined || value === null || value === "") return;
        if (key === "lead_ids" && Array.isArray(value)) {
            value.forEach((id) => query.append("lead_ids[]", String(id)));
            return;
        }
        query.set(key, typeof value === "boolean" ? String(Number(value)) : String(value));
    });

    const orgId = getModulesOrgId();
    const response = await fetch(`${MODULES_API_BASE_URL}/crm/leads/export?${query.toString()}`, {
        method: "GET",
        headers: { Authorization: `Bearer ${getModulesToken() || token}`, ...(orgId ? { "X-Organization-Id": orgId } : {}), Accept: "text/csv" },
    });

    if (!response.ok) {
        let message = `Leads export failed with status ${response.status}`;
        try {
            const payload = (await response.json()) as ApiEnvelope<unknown> & { errors?: Record<string, string[]> };
            message = payload.message || message;
            if (payload.errors) {
                throw new ApiRequestError(message, response.status, payload.errors);
            }
        } catch (err) {
            if (err instanceof ApiRequestError) throw err;
            // Fall through to generic error when response is not JSON.
        }

        throw new Error(message);
    }

    const disposition = response.headers.get("content-disposition") ?? "";
    const utf8FilenameMatch = disposition.match(/filename\*=UTF-8''([^;]+)/i);
    const filenameMatch = disposition.match(/filename="?([^"]+)"?/i);
    const filename = utf8FilenameMatch?.[1]
        ? decodeURIComponent(utf8FilenameMatch[1])
        : (filenameMatch?.[1] ?? `crm-leads-export.${params.format === "xlsx" ? "xlsx" : "csv"}`);

    return { blob: await response.blob(), filename };
}

export function getAgentUploadsOverview(
    params: Pick<ListLeadsParams, "company_id">,
    token: string,
    basePath: ApiRoleBasePath = "/admin"
): Promise<ApiEnvelope<AgentUploadOverview>> {
    const query = buildQuery({ company_id: params.company_id });

    return apiRequest<AgentUploadOverview>({
        method: "GET",
        path: withBase(basePath, `/crm/leads/agent-uploads-overview${query}`),
        token,
    });
}

export type CrmTrendPeriod = "week" | "month";

export type CrmTrendPoint = {
    /** YYYY-MM-DD */
    date: string;
    /** "Mon"..."Sun" for a week, the day number for a month. */
    label: string;
    value: number;
    is_future: boolean;
};

/** New leads per day for one week (Mon to Sun) or one month. */
export type CrmLeadsTrend = {
    period: CrmTrendPeriod;
    start: string;
    end: string;
    /** "17 to 23 Nov 2026" or "October 2026" */
    label: string;
    points: CrmTrendPoint[];
    total: number;
    highlight_date: string | null;
    is_current: boolean;
    has_next: boolean;
    earliest_date: string | null;
};

/** Board filters for the trend chart; it sets its own dates. */
export type CrmLeadsTrendParams = Omit<CrmLeadsAnalyticsParams, "created_from" | "created_to"> & {
    period?: CrmTrendPeriod;
    /** Any day in the wanted week/month, YYYY-MM-DD. */
    date?: string;
};

export function getCrmLeadsTrend(
    params: CrmLeadsTrendParams,
    token: string,
    basePath: ApiRoleBasePath = "/admin"
): Promise<ApiEnvelope<CrmLeadsTrend>> {
    const query = buildQuery({
        company_id: params.company_id,
        ...filterQuery(params),
        period: params.period,
        date: params.date,
    });

    return apiRequest<CrmLeadsTrend>({
        method: "GET",
        path: withBase(basePath, `/crm/leads/trend${query}`),
        token,
    });
}

export function getCrmLeadsAnalytics(
    params: CrmLeadsAnalyticsParams,
    token: string,
    basePath: ApiRoleBasePath = "/admin"
): Promise<ApiEnvelope<CrmLeadsAnalytics>> {
    const query = buildQuery({
        ...filterQuery(params),
        company_id: params.company_id,
        pipeline_id: params.pipeline_id,
        status: params.status,
    });

    return apiRequest<CrmLeadsAnalytics>({
        method: "GET",
        path: withBase(basePath, `/crm/leads/analytics${query}`),
        token,
    });
}
