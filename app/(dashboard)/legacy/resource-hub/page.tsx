"use client";

import { useState } from "react";
import { BookOpen, FileText, FolderOpen, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Card, PageHeader, Pill, TablePagination, formatDate, inputClass, primaryButtonClass } from "@/components/legacy/legacy-ui";
import { Field, FilePicker, FormModal, HtmlEditor, HtmlPreview, SearchBox, SegmentedTabs, TranslationsEditor, fieldErrors, ghostButtonClass, textareaClass, useDebounced } from "@/components/legacy/legacy-form";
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
import type { BlogFilters, BlogFormValues, CategoryFormValues, LegacyBlog, LegacyCategory } from "@/lib/api/legacy-modules";
import { MarketingApiError } from "@/lib/api/marketing-engine";

const errorMessage = (err: unknown, fallback: string) => (err instanceof MarketingApiError ? err.message : fallback);

export default function ResourceHubPage() {
  const [view, setView] = useState<"resources" | "categories">("resources");

  return (
    <>
      <PageHeader title="Resource Hub" description="Articles, guides and downloadable PDFs shown in the Resource Hub on the P23 Africa website." />
      <SegmentedTabs label="Resource hub" value={view} onChange={setView} tabs={[{ value: "resources", label: "Resources" }, { value: "categories", label: "Categories" }]} />
      {view === "resources" ? <Resources /> : <Categories />}
    </>
  );
}

function Resources() {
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
    <Card className="p-4">
      <div className="flex flex-col md:flex-row gap-2 md:items-center">
        <SearchBox value={search} onChange={(s) => { setSearch(s); setFilters((f) => ({ ...f, page: 1 })); }} placeholder="Search title…" label="Search resources" />
        <select
          aria-label="Category"
          value={filters.category_id ?? ""}
          onChange={(e) => setFilters((f) => ({ ...f, category_id: e.target.value ? Number(e.target.value) : "", page: 1 }))}
          className={`${inputClass} md:w-52`}
        >
          <option value="">All categories</option>
          {(categories.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <button type="button" onClick={() => setEditing("new")} className={primaryButtonClass}><Plus size={14} /> New resource</button>
      </div>

      <div className="mt-4">
        {list.isError ? (
          <ErrorState title="Could not load resources" description={errorMessage(list.error, "Please try again.")} onRetry={() => void list.refetch()} />
        ) : list.isLoading ? (
          <div className="space-y-2">{Array.from({ length: 5 }).map((_, i) => <div key={i} className="h-20 rounded-2xl bg-gray-50 animate-pulse" />)}</div>
        ) : rows.length === 0 ? (
          <EmptyState icon={BookOpen} title="No resources" description="Nothing matches these filters." />
        ) : (
          <ul className="space-y-2">
            {rows.map((b) => (
              <li key={b.id} className="flex items-center gap-3 rounded-2xl border border-gray-100 bg-[#F9FAFB] p-3">
                {b.image_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={b.image_url} alt="" className="h-14 w-20 shrink-0 rounded-lg object-cover border border-gray-200" loading="lazy" />
                ) : (
                  <div className="h-14 w-20 shrink-0 rounded-lg bg-white border border-gray-200 flex items-center justify-center text-gray-300"><BookOpen size={18} /></div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-semibold text-[#101828]">{b.title}</p>
                  {b.subtitle && <p className="truncate text-[12px] text-[#667085]">{b.subtitle}</p>}
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[#98a2b3]">
                    {b.category_name && <Pill tone="teal">{b.category_name}</Pill>}
                    {b.pdf_url && <a href={b.pdf_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[#17586a] hover:underline"><FileText size={11} /> PDF</a>}
                    <span>{formatDate(b.created_at)}</span>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button type="button" aria-label={`Edit ${b.title}`} onClick={() => setEditing(b.id)} className="rounded-full p-2 text-[#475467] hover:bg-gray-200/60 cursor-pointer"><Pencil size={15} /></button>
                  <button type="button" aria-label={`Delete ${b.title}`} onClick={() => setDeleting(b)} className="rounded-full p-2 text-[#475467] hover:bg-red-50 hover:text-red-600 cursor-pointer"><Trash2 size={15} /></button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      <TablePagination result={list.data} fetching={list.isFetching} onPageChange={(page) => setFilters((f) => ({ ...f, page }))} />

      {editing !== null && <BlogFormModal key={editing} id={editing === "new" ? null : editing} categories={categories.data ?? []} onClose={() => setEditing(null)} />}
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

function BlogFormModal({ id, categories, onClose }: { id: number | null; categories: LegacyCategory[]; onClose: () => void }) {
  const detail = useLegacyBlog(id);
  if (id !== null && !detail.data) {
    return (
      <FormModal isOpen title="Edit resource" onClose={onClose} footer={null}>
        {detail.isError ? <ErrorState title="Could not load the resource" description={errorMessage(detail.error, "Please try again.")} /> : <p className="flex items-center gap-2 text-[13px] text-gray-500"><Loader2 size={14} className="animate-spin" /> Loading…</p>}
      </FormModal>
    );
  }
  return <BlogForm blog={detail.data ?? null} categories={categories} onClose={onClose} />;
}

function BlogForm({ blog, categories, onClose }: { blog: LegacyBlog | null; categories: LegacyCategory[]; onClose: () => void }) {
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
      title={blog ? "Edit resource" : "New resource"}
      onClose={() => !save.isPending && onClose()}
      width="max-w-[820px]"
      footer={
        <>
          {blog && <button type="button" onClick={() => setPreview((p) => !p)} className={`${ghostButtonClass} mr-auto`}>{preview ? "Back to form" : "Preview content"}</button>}
          <button type="button" onClick={onClose} disabled={save.isPending} className={ghostButtonClass}>Cancel</button>
          <button type="button" onClick={submit} disabled={save.isPending} className={primaryButtonClass}>{save.isPending && <Loader2 size={13} className="animate-spin" />} {blog ? "Save changes" : "Publish"}</button>
        </>
      }
    >
      {preview ? (
        <div className="space-y-3">
          <h3 className="text-[18px] font-semibold text-[#101828]">{v.title}</h3>
          {v.subtitle && <p className="text-[13px] text-[#667085]">{v.subtitle}</p>}
          <HtmlPreview html={v.content_1 + (v.content_2 ? `<hr/>${v.content_2}` : "")} height={420} />
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Title" required error={errors.title} className="sm:col-span-2"><input value={v.title} onChange={(e) => set("title", e.target.value)} className={inputClass} maxLength={255} /></Field>
          <Field label="Subtitle" error={errors.subtitle} className="sm:col-span-2"><textarea value={v.subtitle} onChange={(e) => set("subtitle", e.target.value)} rows={2} className={textareaClass} maxLength={999} /></Field>
          <Field label="Category" error={errors.category_id}>
            <select value={v.category_id} onChange={(e) => set("category_id", e.target.value ? Number(e.target.value) : "")} className={inputClass}>
              <option value="">No category</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="Publish date" hint="Leave as is, or backdate the resource." error={errors.created_at}>
            <input type="date" value={v.created_at} onChange={(e) => set("created_at", e.target.value)} className={inputClass} />
          </Field>
          <FilePicker label="Cover image" kind="image" accept="image/*" hint="Up to 5 MB." file={v.image ?? null} currentUrl={blog?.image_url} removed={v.remove_image} onFile={(f) => set("image", f)} onRemoveChange={(r) => set("remove_image", r)} error={errors.image} />
          <FilePicker label="PDF download" kind="pdf" accept="application/pdf" hint="Optional, up to 10 MB." file={v.pdf ?? null} currentUrl={blog?.pdf_url} removed={v.remove_pdf} onFile={(f) => set("pdf", f)} onRemoveChange={(r) => set("remove_pdf", r)} error={errors.pdf} />
          <div className="sm:col-span-2"><Field label="Content" required error={errors.content_1}><HtmlEditor value={v.content_1} onChange={(c) => set("content_1", c)} rows={12} /></Field></div>
          <div className="sm:col-span-2"><Field label="Additional content" error={errors.content_2}><HtmlEditor value={v.content_2} onChange={(c) => set("content_2", c)} rows={6} /></Field></div>
          <div className="sm:col-span-2">
            <TranslationsEditor
              value={v.translations}
              onChange={(t) => set("translations", t)}
              fields={[{ key: "title", label: "Title" }, { key: "subtitle", label: "Subtitle", multiline: true }, { key: "content_1", label: "Content", html: true }, { key: "content_2", label: "Additional content", html: true }]}
            />
          </div>
        </div>
      )}
    </FormModal>
  );
}

function Categories() {
  const categories = useLegacyCategories();
  const [editing, setEditing] = useState<LegacyCategory | "new" | null>(null);
  const [deleting, setDeleting] = useState<LegacyCategory | null>(null);
  const remove = useDeleteLegacyCategory();
  const rows = categories.data ?? [];

  return (
    <Card className="p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[13px] text-[#475467]">{rows.length} categor{rows.length === 1 ? "y" : "ies"}</p>
        <button type="button" onClick={() => setEditing("new")} className={primaryButtonClass}><Plus size={14} /> New category</button>
      </div>
      <div className="mt-3">
        {categories.isError ? (
          <ErrorState title="Could not load categories" description={errorMessage(categories.error, "Please try again.")} onRetry={() => void categories.refetch()} />
        ) : categories.isLoading ? (
          <div className="h-32 rounded-2xl bg-gray-50 animate-pulse" />
        ) : rows.length === 0 ? (
          <EmptyState icon={FolderOpen} title="No categories" description="Create one to group resources." />
        ) : (
          <ul className="divide-y divide-gray-100">
            {rows.map((c) => (
              <li key={c.id} className="flex items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-semibold text-[#101828]">{c.name}</p>
                  {c.description && <p className="text-[12px] text-[#667085] line-clamp-2">{c.description}</p>}
                </div>
                <Pill tone="slate">{c.blogs_count ?? 0} resource(s)</Pill>
                <button type="button" aria-label={`Edit ${c.name}`} onClick={() => setEditing(c)} className="rounded-full p-2 text-[#475467] hover:bg-gray-100 cursor-pointer"><Pencil size={15} /></button>
                <button type="button" aria-label={`Delete ${c.name}`} onClick={() => setDeleting(c)} className="rounded-full p-2 text-[#475467] hover:bg-red-50 hover:text-red-600 cursor-pointer"><Trash2 size={15} /></button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {editing && <CategoryForm key={editing === "new" ? "new" : editing.id} category={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      <ConfirmActionModal
        isOpen={deleting !== null}
        tone="danger"
        title="Delete this category?"
        description={`"${deleting?.name ?? ""}" will be deleted on the P23 Africa website.${deleting?.blogs_count ? ` ${deleting.blogs_count} resource(s) use it.` : ""}`}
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
  const [v, setV] = useState<CategoryFormValues>({ name: category?.name ?? "", description: category?.description ?? "", translations: category?.translations ?? {} });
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
      title={category ? "Edit category" : "New category"}
      onClose={() => !save.isPending && onClose()}
      width="max-w-[560px]"
      footer={
        <>
          <button type="button" onClick={onClose} disabled={save.isPending} className={ghostButtonClass}>Cancel</button>
          <button type="button" onClick={submit} disabled={save.isPending} className={primaryButtonClass}>{save.isPending && <Loader2 size={13} className="animate-spin" />} Save</button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Name" required error={errors.name}><input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} className={inputClass} maxLength={255} /></Field>
        <Field label="Description" error={errors.description}><textarea value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} rows={3} className={textareaClass} /></Field>
        <TranslationsEditor value={v.translations} onChange={(t) => setV({ ...v, translations: t })} fields={[{ key: "name", label: "Name" }, { key: "description", label: "Description", multiline: true }]} />
      </div>
    </FormModal>
  );
}
