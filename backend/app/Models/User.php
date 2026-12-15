<?php

namespace App\Models;

use App\Support\Roles;
use Database\Factories\UserFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\HasApiTokens;
use Spatie\Permission\Traits\HasRoles;

#[Fillable(['name', 'email', 'password', 'avatar_path', 'status', 'last_login_at'])]
#[Hidden(['password', 'remember_token'])]
class User extends Authenticatable
{
    public const STATUS_ACTIVE = 'active';

    public const STATUS_SUSPENDED = 'suspended';

    /** @use HasFactory<UserFactory> */
    use HasApiTokens, HasFactory, HasRoles, Notifiable;

    /**
     * Spatie roles are checked against the Sanctum-authenticated "web" guard models.
     */
    protected string $guard_name = 'web';

    /**
     * Mirrors the column default so new instances are active in memory too.
     *
     * @var array<string, mixed>
     */
    protected $attributes = [
        'status' => self::STATUS_ACTIVE,
    ];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'last_login_at' => 'datetime',
            'password' => 'hashed',
        ];
    }

    public function isActive(): bool
    {
        return $this->status === self::STATUS_ACTIVE;
    }

    /**
     * Served by AvatarController, so photos load without a public/storage
     * symlink. Paths outside avatars/ (none are written today) fall back to
     * the disk URL.
     */
    public function avatarUrl(): ?string
    {
        if (! $this->avatar_path) {
            return null;
        }

        return str_starts_with($this->avatar_path, 'avatars/')
            ? route('avatars.show', ['file' => basename($this->avatar_path)])
            : Storage::disk('public')->url($this->avatar_path);
    }

    /**
     * Membership of the single workspace organization used by the ported
     * Sales Engine / CRM modules (see App\Support\OrgContext).
     */
    public function organizations(): BelongsToMany
    {
        return $this->belongsToMany(Organization::class, 'organization_users')
            ->withPivot('role')
            ->withTimestamps();
    }

    public function defaultOrganization(): ?Organization
    {
        return $this->organizations()->orderBy('organization_users.id')->first();
    }

    /**
     * The highest-privilege role the user holds (admin > supervisor > staff).
     */
    public function primaryRole(): ?string
    {
        $names = $this->getRoleNames();

        foreach (Roles::ALL as $role) {
            if ($names->contains($role)) {
                return $role;
            }
        }

        return null;
    }
}
