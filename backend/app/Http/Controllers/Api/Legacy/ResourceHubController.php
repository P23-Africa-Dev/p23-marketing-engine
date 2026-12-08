<?php

namespace App\Http\Controllers\Api\Legacy;

use App\Http\Controllers\Controller;
use App\Legacy\BridgeFile;
use App\Legacy\LegacyActionRunner;
use App\Models\Legacy\LegacyBlog;
use App\Models\Legacy\LegacyCategory;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;

/**
 * Content › Resource Hub — blogs/resources and categories
 * (mirrors /admin/blogs and /admin/blogs/categories).
 */
class ResourceHubController extends Controller
{
    private const BLOG_TRANSLATABLE = ['title', 'subtitle', 'content_1', 'content_2'];

    private const CATEGORY_TRANSLATABLE = ['name', 'description'];

    // ---- Blogs -------------------------------------------------------------

    public function blogs(Request $request): JsonResponse
    {
        $request->validate([
            'search' => ['nullable', 'string', 'max:200'],
            'category_id' => ['nullable', 'integer'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        $page = LegacyBlog::query()
            ->when($request->filled('category_id'), fn (Builder $q) => $q->where('category_id', $request->integer('category_id')))
            ->when($request->filled('search'), function (Builder $q) use ($request) {
                $term = '%'.addcslashes($request->string('search')->trim()->toString(), '%_\\').'%';
                $q->where(fn (Builder $w) => $w->where('title', 'like', $term)->orWhere('subtitle', 'like', $term));
            })
            ->orderByDesc('legacy_created_at')->orderByDesc('legacy_id')
            ->paginate(min(100, max(1, (int) $request->integer('per_page', 12))))
            ->withQueryString();

        $categories = $this->categoryNames();

        return response()->json([
            'data' => collect($page->items())->map(fn (LegacyBlog $b) => $this->blogArray($b, $categories, false))->all(),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'per_page' => $page->perPage(), 'total' => $page->total()],
        ]);
    }

    public function showBlog(int $blog): JsonResponse
    {
        return response()->json(['data' => $this->blogArray($this->findBlog($blog), $this->categoryNames(), true)]);
    }

    public function storeBlog(Request $request, LegacyActionRunner $runner): JsonResponse
    {
        $response = $runner->run($request->user(), 'blogs', 'POST', 'blogs', $this->blogPayload($request, creating: true));

        return response()->json(['message' => 'Resource created.', 'data' => $this->freshBlog((int) ($response['data']['id'] ?? 0))], 201);
    }

    public function updateBlog(Request $request, int $blog, LegacyActionRunner $runner): JsonResponse
    {
        $this->findBlog($blog);
        $runner->run($request->user(), 'blogs', 'POST', "blogs/{$blog}", $this->blogPayload($request, creating: false));

        return response()->json(['message' => 'Resource updated.', 'data' => $this->freshBlog($blog)]);
    }

    public function destroyBlog(Request $request, int $blog, LegacyActionRunner $runner): JsonResponse
    {
        $this->findBlog($blog);
        $runner->run($request->user(), 'blogs', 'DELETE', "blogs/{$blog}");

        return response()->json(['message' => 'Resource deleted.']);
    }

    // ---- Categories --------------------------------------------------------

    public function categories(): JsonResponse
    {
        $counts = LegacyBlog::query()->selectRaw('category_id, COUNT(*) as total')->groupBy('category_id')->pluck('total', 'category_id');

        return response()->json(['data' => LegacyCategory::query()->orderBy('name')->get()
            ->map(fn (LegacyCategory $c) => $this->categoryArray($c) + ['blogs_count' => (int) ($counts[$c->legacy_id] ?? 0)])
            ->all()]);
    }

    public function storeCategory(Request $request, LegacyActionRunner $runner): JsonResponse
    {
        $response = $runner->run($request->user(), 'categories', 'POST', 'categories', $this->categoryPayload($request));

        return response()->json(['message' => 'Category created.', 'data' => $this->freshCategory((int) ($response['data']['id'] ?? 0))], 201);
    }

    public function updateCategory(Request $request, int $category, LegacyActionRunner $runner): JsonResponse
    {
        $this->findCategory($category);
        $runner->run($request->user(), 'categories', 'POST', "categories/{$category}", $this->categoryPayload($request));

        return response()->json(['message' => 'Category updated.', 'data' => $this->freshCategory($category)]);
    }

    public function destroyCategory(Request $request, int $category, LegacyActionRunner $runner): JsonResponse
    {
        $this->findCategory($category);
        $runner->run($request->user(), 'categories', 'DELETE', "categories/{$category}");

        return response()->json(['message' => 'Category deleted.']);
    }

    // ---- helpers -----------------------------------------------------------

    /**
     * @return array<string, mixed>
     */
    private function blogPayload(Request $request, bool $creating): array
    {
        $data = $request->validate([
            'title' => ['required', 'string', 'max:255'],
            'subtitle' => ['nullable', 'string', 'max:999'],
            'content_1' => ['required', 'string'],
            'content_2' => ['nullable', 'string'],
            'image' => ['nullable', 'image', 'max:5048'],
            'pdf' => ['nullable', 'mimes:pdf', 'max:10240'],
            'created_at' => ['nullable', 'date'],
            'category_id' => ['nullable', 'integer', function ($attr, $value, $fail) {
                if ($value && ! LegacyCategory::query()->where('legacy_id', $value)->exists()) {
                    $fail('The selected category does not exist.');
                }
            }],
            'remove_image' => ['nullable', 'boolean'],
            'remove_pdf' => ['nullable', 'boolean'],
            'translations' => ['nullable'],
        ]);

        $payload = collect($data)->only(['title', 'subtitle', 'content_1', 'content_2', 'created_at', 'category_id'])->all();
        $payload['category_id'] = $data['category_id'] ?? null;
        $payload['translations'] = BridgeFile::translations($request->input('translations'), self::BLOG_TRANSLATABLE);
        $payload['image'] = BridgeFile::encode($request->file('image'));
        $payload['pdf'] = BridgeFile::encode($request->file('pdf'));

        if (! $creating) {
            $payload['remove_image'] = $request->boolean('remove_image');
            $payload['remove_pdf'] = $request->boolean('remove_pdf');
        }

        return array_filter($payload, fn ($v, $k) => $v !== null || $k === 'category_id', ARRAY_FILTER_USE_BOTH);
    }

    /**
     * @return array<string, mixed>
     */
    private function categoryPayload(Request $request): array
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'description' => ['nullable', 'string'],
            'translations' => ['nullable'],
        ]);

        return [
            'name' => $data['name'],
            'description' => $data['description'] ?? null,
            'translations' => BridgeFile::translations($request->input('translations'), self::CATEGORY_TRANSLATABLE),
        ];
    }

    /**
     * @param  Collection<int, string>  $categories
     * @return array<string, mixed>
     */
    private function blogArray(LegacyBlog $b, $categories, bool $detail): array
    {
        return [
            'id' => $b->legacy_id,
            'title' => $b->title,
            'slug' => $b->slug,
            'subtitle' => $b->subtitle,
            'image_url' => $b->image_path_url,
            'pdf_url' => $b->pdf_path_url,
            'category_id' => $b->category_id,
            'category_name' => $b->category_id ? ($categories[$b->category_id] ?? null) : null,
            'created_at' => $b->legacy_created_at?->toIso8601String(),
            'updated_at' => $b->legacy_updated_at?->toIso8601String(),
        ] + ($detail ? [
            'content_1' => $b->content_1,
            'content_2' => $b->content_2,
            'translations' => (object) ($b->translations ?? []),
        ] : []);
    }

    /**
     * @return array<string, mixed>
     */
    private function categoryArray(LegacyCategory $c): array
    {
        return [
            'id' => $c->legacy_id,
            'name' => $c->name,
            'description' => $c->description,
            'translations' => (object) ($c->translations ?? []),
            'created_at' => $c->legacy_created_at?->toIso8601String(),
        ];
    }

    /**
     * @return Collection<int, string>
     */
    private function categoryNames()
    {
        return LegacyCategory::query()->pluck('name', 'legacy_id');
    }

    /**
     * @return array<string, mixed>|null
     */
    private function freshBlog(int $id): ?array
    {
        $blog = LegacyBlog::query()->where('legacy_id', $id)->first();

        return $blog ? $this->blogArray($blog, $this->categoryNames(), true) : null;
    }

    /**
     * @return array<string, mixed>|null
     */
    private function freshCategory(int $id): ?array
    {
        $category = LegacyCategory::query()->where('legacy_id', $id)->first();

        return $category ? $this->categoryArray($category) : null;
    }

    private function findBlog(int $id): LegacyBlog
    {
        return LegacyBlog::query()->where('legacy_id', $id)->firstOrFail();
    }

    private function findCategory(int $id): LegacyCategory
    {
        return LegacyCategory::query()->where('legacy_id', $id)->firstOrFail();
    }
}
