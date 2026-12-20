<?php

namespace App\Services\Crm\Concerns;

use App\Models\Crm\CrmLabel;
use App\Models\Crm\CrmLead;
use App\Models\LeadFieldDefinition;
use App\Models\Organization;
use App\Models\User;
use App\Services\Crm\CrmLeadService;
use App\Support\Crm\LeadOrigin;
use App\Support\LeadCustomFieldValues;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Arr;
use Illuminate\Support\Collection;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Bulk import (preview and commit) and CSV export of leads.
 *
 * Part of {@see CrmLeadService}: split out by section
 * only; it uses the service's constants, properties and helpers.
 */
trait ImportsAndExportsLeads
{
    /**
     * Factory23 import: per-row validation, fuzzy stage matching, in-file and
     * database duplicate detection, create|skip|update policies. One failing
     * row never aborts the batch.
     *
     * @param  array<int, array<string, mixed>>  $rows
     * @return array<string, mixed>
     */
    public function import(array $rows, int $pipelineId, string $policy, User $user, bool $preview, int $rowOffset = 0): array
    {
        if (! $this->bulkImportEnabled()) {
            throw ValidationException::withMessages([
                'import' => 'Bulk import is turned off for your organisation. An owner or admin can turn it on in CRM settings.',
            ]);
        }

        $pipeline = $this->resolvePipeline($pipelineId, $user);
        $labels = $this->labels()->get();
        $fieldDefinitions = LeadCustomFieldValues::visibleDefinitions($this->org()->id);

        $failed = [];
        $duplicates = [];
        $skipped = [];
        $importedIds = [];
        $created = 0;
        $updatedCount = 0;
        $seen = [];

        foreach (array_values($rows) as $i => $raw) {
            $rowIndex = $rowOffset + $i + 1;
            [$row, $errors] = $this->validateImportRow((array) $raw, $labels, $fieldDefinitions);

            if ($errors !== []) {
                $failed[] = ['row_index' => $rowIndex, 'data' => $raw, 'errors' => array_values($errors), 'field_errors' => $errors];

                continue;
            }

            $keys = array_filter([
                filled($row['email'] ?? null) ? 'email:'.$row['email'] : null,
                strlen(preg_replace('/\D+/', '', (string) ($row['phone'] ?? ''))) >= 7 ? 'phone:'.preg_replace('/\D+/', '', (string) $row['phone']) : null,
            ]);
            $inFile = collect($keys)->first(fn ($key) => isset($seen[$key]));
            foreach ($keys as $key) {
                $seen[$key] ??= $rowIndex;
            }

            $existing = $this->findDuplicate($row['email'] ?? null, $row['phone'] ?? null);
            if ($existing) {
                $duplicates[] = ['row_index' => $rowIndex, 'data' => $raw, 'existing_lead_id' => $existing->id, 'existing_lead_name' => $existing->name];
            }

            if ($preview) {
                continue;
            }

            if ($inFile && $policy !== 'create') {
                $skipped[] = ['row_index' => $rowIndex, 'data' => $raw, 'reason' => "Duplicate of row {$seen[$inFile]} in this file"];

                continue;
            }

            if ($existing && $policy === 'skip') {
                $skipped[] = ['row_index' => $rowIndex, 'data' => $raw, 'reason' => 'A lead with this email or phone already exists'];

                continue;
            }

            try {
                if ($existing && $policy === 'update') {
                    if (! $this->canManage($user) && $existing->created_by_user_id !== $user->id && $existing->assigned_to_user_id !== $user->id) {
                        $skipped[] = ['row_index' => $rowIndex, 'data' => $raw, 'reason' => 'The matching lead belongs to someone else'];

                        continue;
                    }
                    $changes = array_filter($row, fn ($v) => $v !== null && $v !== '' && $v !== []);
                    if (! empty($row['custom_fields'])) {
                        // Only the columns present in the file change; other values stay.
                        $changes['custom_fields'] = array_replace(is_array($existing->custom_fields) ? $existing->custom_fields : [], $row['custom_fields']);
                        $changes['custom_fields_mode'] = 'import';
                    } else {
                        unset($changes['custom_fields']);
                    }
                    $this->update($existing, $changes + ['pipeline_id' => $pipeline->id], $user);
                    $updatedCount++;
                    $importedIds[] = $existing->id;
                } else {
                    $lead = $this->create($row + [
                        'pipeline_id' => $pipeline->id,
                        'capture_method' => 'import',
                        'source' => $row['source'] ?? 'bulk_import',
                        'custom_fields_mode' => 'import',
                    ], $user);
                    $created++;
                    $importedIds[] = $lead->id;
                }
            } catch (ValidationException $e) {
                $failed[] = ['row_index' => $rowIndex, 'data' => $raw, 'errors' => Arr::flatten($e->errors()), 'field_errors' => $e->errors()];
            } catch (\Throwable $e) {
                report($e);
                $failed[] = ['row_index' => $rowIndex, 'data' => $raw, 'errors' => ['This row could not be saved.'], 'server_error' => true];
            }
        }

        if ($preview) {
            return [
                'total_rows' => count($rows),
                'valid_count' => count($rows) - count($failed),
                'duplicate_count' => count($duplicates),
                'error_rows' => $failed,
                'duplicate_rows' => $duplicates,
            ];
        }

        return [
            'imported_count' => $created,
            'updated_count' => $updatedCount,
            'skipped_count' => count($skipped),
            'failed_rows' => $failed,
            'skipped_rows' => $skipped,
            'imported_lead_ids' => $importedIds,
        ];
    }

    /**
     * @param  array<string, mixed>  $row
     * @return array{0: array<string, mixed>, 1: array<string, string>}
     */
    private function validateImportRow(array $row, Collection $labels, Collection $fieldDefinitions): array
    {
        $errors = [];
        $clean = $this->normalizePayload(Arr::only($row, [
            'name', 'email', 'phone', 'location', 'company_name', 'company_email', 'website', 'position', 'industry',
            'profile_urls', 'source', 'priority', 'budget_amount', 'budget_currency', 'budget', 'next_action', 'mobile',
        ]));
        unset($clean['budget'], $clean['mobile']);

        if (blank($clean['name'] ?? null)) {
            $clean['name'] = $clean['company_name'] ?? null;
        }
        if (blank($clean['name'] ?? null)) {
            $errors['name'] = 'Name is required (or provide a company name).';
        } elseif (mb_strlen($clean['name']) > 255) {
            $errors['name'] = 'Name must be 255 characters or fewer.';
        }

        foreach (['email' => 'Email', 'company_email' => 'Company email'] as $field => $label) {
            if (filled($clean[$field] ?? null) && ! filter_var($clean[$field], FILTER_VALIDATE_EMAIL)) {
                $errors[$field] = "{$label} is not a valid email address.";
            }
        }
        if (filled($row['website'] ?? null) && blank($clean['website'] ?? null)) {
            $errors['website'] = 'Website is not a valid URL.';
        }
        if (filled($clean['phone'] ?? null) && mb_strlen($clean['phone']) > 40) {
            $errors['phone'] = 'Phone must be 40 characters or fewer.';
        }

        if (filled($clean['priority'] ?? null)) {
            $clean['priority'] = mb_strtolower((string) $clean['priority']);
            if (! in_array($clean['priority'], CrmLead::PRIORITIES, true)) {
                $errors['priority'] = 'Priority must be low, medium, high or urgent.';
            }
        } else {
            unset($clean['priority']);
        }

        if (isset($clean['budget_amount']) && $clean['budget_amount'] !== '' && $clean['budget_amount'] !== null) {
            $amount = str_replace(',', '', (string) $clean['budget_amount']);
            if (! is_numeric($amount) || (float) $amount < 0) {
                $errors['budget_amount'] = 'Budget must be a number of 0 or more.';
            } else {
                $clean['budget_amount'] = (float) $amount;
                $clean['budget_currency'] ??= 'GBP';
            }
        } else {
            unset($clean['budget_amount']);
        }
        if (filled($clean['budget_currency'] ?? null) && ! preg_match('/^[A-Z]{3}$/', $clean['budget_currency'])) {
            $errors['budget_currency'] = 'Currency must be a 3-letter code such as USD.';
        }

        if (filled($row['status'] ?? null)) {
            $match = $this->matchLabel((string) $row['status'], $labels);
            if ($match) {
                $clean['status'] = $match->slug;
            } else {
                $closest = $labels->sortBy(fn (CrmLabel $l) => levenshtein(mb_strtolower((string) $row['status']), mb_strtolower($l->name)))->first();
                $hint = $closest && levenshtein(mb_strtolower((string) $row['status']), mb_strtolower($closest->name)) <= 4
                    ? " Did you mean \"{$closest->name}\"?" : '';
                $errors['status'] = "Unknown stage \"{$row['status']}\".".$hint;
            }
        }

        $clean['custom_fields'] = [];
        if (array_key_exists('custom_fields', $row)) {
            if (! is_array($row['custom_fields'])) {
                $errors['custom_fields'] = 'Custom fields must be an object.';
            } else {
                try {
                    $clean['custom_fields'] = LeadCustomFieldValues::normalize($fieldDefinitions, $row['custom_fields'], [], 'import');
                } catch (ValidationException $e) {
                    foreach ($e->errors() as $key => $messages) {
                        $errors[str_starts_with((string) $key, 'custom_fields.') ? (string) $key : 'custom_fields'] = (string) ($messages[0] ?? 'Invalid value.');
                    }
                }
            }
        }

        return [$clean, $errors];
    }

    private function matchLabel(string $value, Collection $labels): ?CrmLabel
    {
        $key = Str::of($value)->lower()->trim()->replace(['-', ' '], '_')->toString();
        $aliases = ['new_lead' => 'new', 'newly_lead' => 'new', 'proposal' => 'proposal_sent', 'won' => 'converted', 'closed_won' => 'converted', 'closed_lost' => 'lost'];
        $key = $aliases[$key] ?? $key;

        return $labels->first(fn (CrmLabel $l) => $l->slug === $key
            || Str::of($l->name)->lower()->replace(['-', ' '], '_')->toString() === $key);
    }

    /**
     * Rows for the CSV export (Factory23 export headers).
     *
     * @return \Generator<int, array<int, string>>
     */
    public function exportRows(Builder $query): \Generator
    {
        // Resolve everything org-scoped now: the generator body runs while the
        // response streams, after the request's organization context is cleared.
        return $this->exportGenerator(
            $query,
            $this->labels()->pluck('name', 'slug'),
            LeadCustomFieldValues::visibleDefinitions($this->org()->id)->values(),
        );
    }

    /**
     * @param  Collection<string, string>  $labels
     * @return \Generator<int, array<int, string>>
     */
    private function exportGenerator(Builder $query, Collection $labels, Collection $customFields): \Generator
    {
        // Every active custom field becomes a column after the standard ones.
        yield array_merge(array_keys(self::EXPORT_COLUMNS), $customFields->map(fn (LeadFieldDefinition $f) => $f->label)->all());

        foreach ($query->reorder()->orderBy('id')->lazyById(250) as $lead) {
            $record = [
                'id' => $lead->id, 'name' => $lead->name, 'email' => $lead->email, 'phone' => $lead->phone,
                'location' => $lead->location, 'company_name' => $lead->company_name, 'company_email' => $lead->company_email,
                'website' => $lead->website, 'position' => $lead->position, 'industry' => $lead->industry,
                'profile_urls' => implode(' ', $lead->profile_urls ?? []),
                // The same source label as the CRM shows; an import of this file maps it back.
                'source' => LeadOrigin::label($lead->origin), 'source_detail' => LeadOrigin::detail($lead->source, (string) $lead->origin),
                'status_name' => $labels[$lead->status] ?? $lead->status, 'priority' => $lead->priority,
                'budget_amount' => $lead->budget_amount, 'budget_currency' => $lead->budget_currency,
                'pipeline_name' => $lead->pipeline?->name, 'assignee_name' => $lead->assignee?->name,
                'creator_name' => $lead->creator?->name, 'created_at' => $lead->created_at?->toIso8601String(),
                'updated_at' => $lead->updated_at?->toIso8601String(),
            ];

            $stored = is_array($lead->custom_fields) ? $lead->custom_fields : [];
            $values = array_merge(
                array_map(fn ($field) => (string) ($record[$field] ?? ''), array_values(self::EXPORT_COLUMNS)),
                $customFields->map(fn (LeadFieldDefinition $f) => LeadCustomFieldValues::exportValue($f, $stored[$f->key] ?? null))->all(),
            );

            // Neutralise spreadsheet formula injection.
            yield array_map(fn (string $value) => preg_match('/^[=+@\-\t\r]/', $value) ? "'".$value : $value, $values);
        }
    }
}
