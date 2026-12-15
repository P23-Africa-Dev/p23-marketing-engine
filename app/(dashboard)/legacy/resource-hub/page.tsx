"use client";

import { useState } from "react";
import { BookOpen, FileText, FolderOpen, Globe2, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  Card,
  PageHeader,
  Pill,
  StatCard,
  TablePagination,
  formatDate,
  inputClass,
  primaryButtonClass,
} from "@/components/legacy/legacy-ui";
import {
  Field,
  FilePicker,
  FormModal,
  HtmlEditor,
  HtmlPreview,
  SearchBox,
  SegmentedTabs,
  TranslationsEditor,
  fieldErrors,
  ghostButtonClass,
  textareaClass,
  useDebounced,
} from "@/components/legacy/legacy-form";
import { ConfirmActionModal } from "@/components/legacy/confirm-action-modal";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import {
  useDeleteLegacyBlog,
  useDeleteLegacyCategory,
  useLegacyBlog,
  useLegacyBlogs,
  useLegacyCategories,
  useSaveLegacyBlog,
  useSaveLegacyCategory,
} from "@/hooks/use-legacy-modules";
import type {
  BlogFilters,
  BlogFormValues,
  CategoryFormValues,
  LegacyBlog,
  LegacyCategory,
} from "@/lib/api/legacy-modules";
import { MarketingApiError } from "@/lib/api/marketing-engine";

const errorMessage = (err: unknown, fallback: string) => (err instanceof MarketingApiError ? err.message : fallback);

export default function ResourceHubPage() {
  const [view, setView] = useState<"resources" | "categories">("resources");
  const categories = useLegacyCategories();
  const totalsQuery = useLegacyBlogs({ page: 1, per_page: 1 });
  const totalResources = totalsQuery.data?.meta.total ?? 0;
  const totalCategories = categories.data?.length ?? 0;
  const totalWithBlogs = (categories.data ?? []).filter((c) => (c.blogs_count ?? 0) > 0).length;

  return (
    <>
      <PageHeader
        eyebrow="P23 AFRICA · CONTENT"
        title="Resource Hub"
        description="Articles, guides and downloadable PDFs shown in the Resource Hub on the P23 Africa website."
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        <StatCard
          variant="hero"
          icon={BookOpen}
          label="Published resources"
          value={totalResources.toLocaleString()}
          hint="Live articles & guides"
          loading={totalsQuery.isLoading}
        />
        <StatCard
          variant="violet"
          icon={FolderOpen}
          label="Categories"
          value={totalCategories}
          hint={`${totalWithBlogs} active with content`}
          loading={categories.isLoading}
        />
        <StatCard
          variant="dark"
          icon={Globe2}
          label="Multilingual ready"
          value="EN · FR · DE · NL"
          hint="Synced directly to p23africa.com"
        />
      </div>

      {view === "resources" ? (
        <Resources view={view} onViewChange={setView} />
      ) : (
        <Categories view={view} onViewChange={setView} />
      )}
    </>
  );
}

function Resources({
  view,
  onViewChange,
}: {
  view: "resources" | "categories";
  onViewChange: (v: "resources" | "categories") => void;
}) {
  const [filters, setFilters] = useState<BlogFilters>({ page: 1, per_page: 12, category_id: "" });
  const [search, setSearch] = useState("");
  const debounced = useDebounced(search.trim());
  const list = useLegacyBlogs({ ...filters, search: debounced || undefined });
  const categories = useLegacyCategories();
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const [deleting, setDeleting] = useState<LegacyBlog | null>(null);
  const remove = useDeleteLegacyBlog();
  const rows = list.data?.data ?? [];

  return (
    <Card className="p-4 sm:p-5">
      <div className="flex flex-col xl:flex-row gap-3 xl:items-center justify-between pb-4 border-b border-[#09232d]/[0.07]">
        <SegmentedTabs
          label="Resource hub"
          value={view}
          onChange={onViewChange}
          tabs={[
            { value: "resources", label: "Resources", count: list.data?.meta.total },
            { value: "categories", label: "Categories", count: categories.data?.length },
          ]}
        />
        <div className="flex flex-col sm:flex-row gap-2 xl:flex-1 xl:max-w-[660px]">
          <SearchBox
            value={search}
            onChange={(s) => {
              setSearch(s);
              setFilters((f) => ({ ...f, page: 1 }));
            }}
            placeholder="Search title…"
            label="Search resources"
          />
          <select
            aria-label="Category"
            value={filters.category_id ?? ""}
            onChange={(e) =>
              setFilters((f) => ({ ...f, category_id: e.target.value ? Number(e.target.value) : "", page: 1 }))
            }
            className={`${inputClass} sm:w-48`}
          >
            <option value="">All categories</option>
            {(categories.data ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <button type="button" onClick={() => setEditing("new")} className={primaryButtonClass}>
            <Plus size={14} /> New resource
          </button>
        </div>
      </div>

      <div className="mt-4">
        {list.isError ? (
          <ErrorState
            title="Could not load resources"
            description={errorMessage(list.error, "Please try again.")}
            onRetry={() => void list.refetch()}
          />
        ) : list.isLoading ? (
          <div className="space-y-2.5">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-20 rounded-2xl bg-slate-100 animate-pulse" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <EmptyState icon={BookOpen} title="No resources" description="Nothing matches these filters." />
        ) : (
          <ul className="space-y-2.5">
            {rows.map((b) => (
              <li
                key={b.id}
                className="flex flex-col sm:flex-row sm:items-center gap-3.5 rounded-2xl border border-[#09232d]/[0.08] bg-[#f8fafb] p-3.5 hover:bg-white hover:border-[#2ae9c9]/60 hover:shadow-sm transition-all"
              >
                <div className="flex items-center gap-3.5 min-w-0 flex-1">
                  {b.image_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={b.image_url}
                      alt=""
                      className="h-16 w-24 shrink-0 rounded-xl object-cover border border-[#09232d]/10"
                      loading="lazy"
                    />
                  ) : (
                    <div
                      className="h-16 w-24 shrink-0 rounded-xl flex items-center justify-center text-[#2ae9c9]"
                      style={{ background: "linear-gradient(135deg, #071e24 0%, #134452 100%)" }}
                    >
                      <BookOpen size={20} />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px] font-bold text-[#09232d]">{b.title}</p>
                    {b.subtitle && <p className="truncate text-[12px] text-[#64748b] mt-0.5">{b.subtitle}</p>}
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-[#64748b]">
                      {b.category_name && <Pill tone="teal">{b.category_name}</Pill>}
                      {b.pdf_url && (
                        <a
                          href={b.pdf_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-full bg-violet-50 border border-violet-200 px-2.5 py-0.5 font-semibold text-violet-700 hover:bg-violet-100 transition-colors"
                        >
                          <FileText size={11} /> PDF attached
                        </a>
                      )}
                      <span className="font-medium">{formatDate(b.created_at)}</span>
                    </div>
                  </div>
                </div>
                <div className="flex shrink-0 items-center justify-end gap-1.5 border-t sm:border-t-0 border-[#09232d]/[0.06] pt-2.5 sm:pt-0">
                  <button
                    type="button"
                    aria-label={`Edit ${b.title}`}
                    onClick={() => setEditing(b.id)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#09232d]/12 bg-white px-3 py-1.5 text-[11.5px] font-semibold text-[#09232d] hover:border-[#0d9488] hover:bg-[#e6fbf7]/60 transition-colors cursor-pointer"
                  >
                    <Pencil size={13} /> Edit
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${b.title}`}
                    onClick={() => setDeleting(b)}
                    className="flex h-8 w-8 items-center justify-center rounded-full border border-[#09232d]/10 bg-white text-[#64748b] hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 transition-colors cursor-pointer"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      <TablePagination
        result={list.data}
        fetching={list.isFetching}
        onPageChange={(page) => setFilters((f) => ({ ...f, page }))}
      />

      {editing !== null && (
        <BlogFormModal
          key={editing}
          id={editing === "new" ? null : editing}
          categories={categories.data ?? []}
          onClose={() => setEditing(null)}
        />
      )}
      <ConfirmActionModal
        isOpen={deleting !== null}
        tone="danger"
        title="Delete this resource?"
        description={`"${deleting?.title ?? ""}" will be removed from the Resource Hub on the P23 Africa website. This cannot be undone.`}
        confirmLabel="Delete"
        busy={remove.isPending}
        onClose={() => !remove.isPending && setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return;
          try {
            toast.success((await remove.mutateAsync(deleting.id)).message);
            setDeleting(null);
          } catch (err) {
            toast.error(errorMessage(err, "Could not delete the resource."));
          }
        }}
      />
    </Card>
  );
}

function BlogFormModal({
  id,
  categories,
  onClose,
}: {
  id: number | null;
  categories: LegacyCategory[];
  onClose: () => void;
}) {
  const detail = useLegacyBlog(id);
  if (id !== null && !detail.data) {
    return (
      <FormModal isOpen eyebrow="Resource Hub" title="Edit resource" onClose={onClose} footer={null}>
        {detail.isError ? (
          <ErrorState
            title="Could not load the resource"
            description={errorMessage(detail.error, "Please try again.")}
          />
        ) : (
          <p className="flex items-center gap-2 text-[13px] text-[#64748b]">
            <Loader2 size={14} className="animate-spin text-[#0d9488]" /> Loading…
          </p>
        )}
      </FormModal>
    );
  }
  return <BlogForm blog={detail.data ?? null} categories={categories} onClose={onClose} />;
}

function BlogForm({
  blog,
  categories,
  onClose,
}: {
  blog: LegacyBlog | null;
  categories: LegacyCategory[];
  onClose: () => void;
}) {
  const [v, setV] = useState<BlogFormValues>({
    title: blog?.title ?? "",
    subtitle: blog?.subtitle ?? "",
    content_1: blog?.content_1 ?? "",
    content_2: blog?.content_2 ?? "",
    category_id: blog?.category_id ?? "",
    created_at: blog?.created_at ? blog.created_at.slice(0, 10) : "",
    translations: blog?.translations ?? {},
    image: null,
    pdf: null,
    remove_image: false,
    remove_pdf: false,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState(false);
  const save = useSaveLegacyBlog();
  const set = <K extends keyof BlogFormValues>(k: K, value: BlogFormValues[K]) => setV((s) => ({ ...s, [k]: value }));

  async function submit() {
    setErrors({});
    try {
      // Only send the publish date when it was changed (keeps the original time of day).
      const originalDate = blog?.created_at ? blog.created_at.slice(0, 10) : "";
      const values = { ...v, created_at: v.created_at !== originalDate ? v.created_at : "" };
      toast.success((await save.mutateAsync({ id: blog?.id ?? null, values })).message);
      onClose();
    } catch (err) {
      setErrors(fieldErrors(err));
      toast.error(errorMessage(err, "Could not save the resource."));
    }
  }

  return (
    <FormModal
      isOpen
      eyebrow="P23 Africa · Resource Hub"
      title={blog ? "Edit resource" : "New resource"}
      subtitle="Publishes directly to the Resource Hub on p23africa.com."
      onClose={() => !save.isPending && onClose()}
      width="max-w-[840px]"
      footer={
        <>
          {blog && (
            <button type="button" onClick={() => setPreview((p) => !p)} className={`${ghostButtonClass} mr-auto`}>
              {preview ? "Back to form" : "Preview content"}
            </button>
          )}
          <button type="button" onClick={onClose} disabled={save.isPending} className={ghostButtonClass}>
            Cancel
          </button>
          <button type="button" onClick={submit} disabled={save.isPending} className={primaryButtonClass}>
            {save.isPending && <Loader2 size={13} className="animate-spin" />} {blog ? "Save changes" : "Publish"}
          </button>
        </>
      }
    >
      {preview ? (
        <div className="rounded-2xl border border-[#09232d]/[0.08] bg-white p-5 space-y-3">
          <h3 className="text-[18px] font-bold text-[#09232d]">{v.title}</h3>
          {v.subtitle && <p className="text-[13px] text-[#64748b]">{v.subtitle}</p>}
          <HtmlPreview html={v.content_1 + (v.content_2 ? `<hr/>${v.content_2}` : "")} height={420} />
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#09232d]/[0.08] bg-white p-4 sm:p-5 grid sm:grid-cols-2 gap-4">
            <Field label="Title" required error={errors.title} className="sm:col-span-2">
              <input value={v.title} onChange={(e) => set("title", e.target.value)} className={inputClass} maxLength={255} />
            </Field>
            <Field label="Subtitle" error={errors.subtitle} className="sm:col-span-2">
              <textarea
                value={v.subtitle}
                onChange={(e) => set("subtitle", e.target.value)}
                rows={2}
                className={textareaClass}
                maxLength={999}
              />
            </Field>
            <Field label="Category" error={errors.category_id}>
              <select
                value={v.category_id}
                onChange={(e) => set("category_id", e.target.value ? Number(e.target.value) : "")}
                className={inputClass}
              >
                <option value="">No category</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Publish date" hint="Leave as is, or backdate the resource." error={errors.created_at}>
              <input
                type="date"
                value={v.created_at}
                onChange={(e) => set("created_at", e.target.value)}
                className={inputClass}
              />
            </Field>
            <FilePicker
              label="Cover image"
              kind="image"
              accept="image/*"
              hint="Up to 5 MB."
              file={v.image ?? null}
              currentUrl={blog?.image_url}
              removed={v.remove_image}
              onFile={(f) => set("image", f)}
              onRemoveChange={(r) => set("remove_image", r)}
              error={errors.image}
            />
            <FilePicker
              label="PDF download"
              kind="pdf"
              accept="application/pdf"
              hint="Optional, up to 10 MB."
              file={v.pdf ?? null}
              currentUrl={blog?.pdf_url}
              removed={v.remove_pdf}
              onFile={(f) => set("pdf", f)}
              onRemoveChange={(r) => set("remove_pdf", r)}
              error={errors.pdf}
            />
          </div>

          <div className="rounded-2xl border border-[#09232d]/[0.08] bg-white p-4 sm:p-5 space-y-4">
            <Field label="Content" required error={errors.content_1}>
              <HtmlEditor value={v.content_1} onChange={(c) => set("content_1", c)} rows={12} />
            </Field>
            <Field label="Additional content" error={errors.content_2}>
              <HtmlEditor value={v.content_2} onChange={(c) => set("content_2", c)} rows={6} />
            </Field>
          </div>

          <TranslationsEditor
            value={v.translations}
            onChange={(t) => set("translations", t)}
            fields={[
              { key: "title", label: "Title" },
              { key: "subtitle", label: "Subtitle", multiline: true },
              { key: "content_1", label: "Content", html: true },
              { key: "content_2", label: "Additional content", html: true },
            ]}
          />
        </div>
      )}
    </FormModal>
  );
}

function Categories({
  view,
  onViewChange,
}: {
  view: "resources" | "categories";
  onViewChange: (v: "resources" | "categories") => void;
}) {
  const categories = useLegacyCategories();
  const [editing, setEditing] = useState<LegacyCategory | "new" | null>(null);
  const [deleting, setDeleting] = useState<LegacyCategory | null>(null);
  const remove = useDeleteLegacyCategory();
  const rows = categories.data ?? [];

  return (
    <Card className="p-4 sm:p-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#09232d]/[0.07]">
        <SegmentedTabs
          label="Resource hub"
          value={view}
          onChange={onViewChange}
          tabs={[
            { value: "resources", label: "Resources" },
            { value: "categories", label: "Categories", count: rows.length },
          ]}
        />
        <button type="button" onClick={() => setEditing("new")} className={primaryButtonClass}>
          <Plus size={14} /> New category
        </button>
      </div>

      <div className="mt-4">
        {categories.isError ? (
          <ErrorState
            title="Could not load categories"
            description={errorMessage(categories.error, "Please try again.")}
            onRetry={() => void categories.refetch()}
          />
        ) : categories.isLoading ? (
          <div className="h-32 rounded-2xl bg-slate-100 animate-pulse" />
        ) : rows.length === 0 ? (
          <EmptyState icon={FolderOpen} title="No categories" description="Create one to group resources." />
        ) : (
          <ul className="space-y-2.5">
            {rows.map((c) => (
              <li
                key={c.id}
                className="flex flex-wrap sm:flex-nowrap items-center gap-3 rounded-2xl border border-[#09232d]/[0.08] bg-[#f8fafb] p-3.5 hover:bg-white hover:border-[#2ae9c9]/60 transition-all"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-violet-700">
                  <FolderOpen size={17} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[13.5px] font-bold text-[#09232d]">{c.name}</p>
                  {c.description && <p className="text-[12px] text-[#64748b] line-clamp-2 mt-0.5">{c.description}</p>}
                </div>
                <div className="flex items-center gap-2 ml-auto">
                  <Pill tone="teal">{c.blogs_count ?? 0} resource(s)</Pill>
                  <button
                    type="button"
                    aria-label={`Edit ${c.name}`}
                    onClick={() => setEditing(c)}
                    className="flex h-8 w-8 items-center justify-center rounded-full border border-[#09232d]/12 bg-white text-[#475569] hover:border-[#0d9488] hover:text-[#09232d] transition-colors cursor-pointer"
                  >
                    <Pencil size={14} />
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${c.name}`}
                    onClick={() => setDeleting(c)}
                    className="flex h-8 w-8 items-center justify-center rounded-full border border-[#09232d]/12 bg-white text-[#475569] hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 transition-colors cursor-pointer"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {editing && (
        <CategoryForm
          key={editing === "new" ? "new" : editing.id}
          category={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
      <ConfirmActionModal
        isOpen={deleting !== null}
        tone="danger"
        title="Delete this category?"
        description={`"${deleting?.name ?? ""}" will be deleted on the P23 Africa website.${
          deleting?.blogs_count ? ` ${deleting.blogs_count} resource(s) use it.` : ""
        }`}
        confirmLabel="Delete"
        busy={remove.isPending}
        onClose={() => !remove.isPending && setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return;
          try {
            toast.success((await remove.mutateAsync(deleting.id)).message);
            setDeleting(null);
          } catch (err) {
            toast.error(errorMessage(err, "Could not delete the category."));
          }
        }}
      />
    </Card>
  );
}

function CategoryForm({ category, onClose }: { category: LegacyCategory | null; onClose: () => void }) {
  const [v, setV] = useState<CategoryFormValues>({
    name: category?.name ?? "",
    description: category?.description ?? "",
    translations: category?.translations ?? {},
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = useSaveLegacyCategory();

  async function submit() {
    setErrors({});
    try {
      toast.success((await save.mutateAsync({ id: category?.id ?? null, values: v })).message);
      onClose();
    } catch (err) {
      setErrors(fieldErrors(err));
      toast.error(errorMessage(err, "Could not save the category."));
    }
  }

  return (
    <FormModal
      isOpen
      eyebrow="P23 Africa · Resource Hub"
      title={category ? "Edit category" : "New category"}
      subtitle="Organize articles and guides across languages."
      onClose={() => !save.isPending && onClose()}
      width="max-w-[580px]"
      footer={
        <>
          <button type="button" onClick={onClose} disabled={save.isPending} className={ghostButtonClass}>
            Cancel
          </button>
          <button type="button" onClick={submit} disabled={save.isPending} className={primaryButtonClass}>
            {save.isPending && <Loader2 size={13} className="animate-spin" />} Save category
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="rounded-2xl border border-[#09232d]/[0.08] bg-white p-4 sm:p-5 space-y-4">
          <Field label="Name" required error={errors.name}>
            <input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} className={inputClass} maxLength={255} />
          </Field>
          <Field label="Description" error={errors.description}>
            <textarea
              value={v.description}
              onChange={(e) => setV({ ...v, description: e.target.value })}
              rows={3}
              className={textareaClass}
            />
          </Field>
        </div>
        <TranslationsEditor
          value={v.translations}
          onChange={(t) => setV({ ...v, translations: t })}
          fields={[
            { key: "name", label: "Name" },
            { key: "description", label: "Description", multiline: true },
          ]}
        />
      </div>
    </FormModal>
  );
}
