import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ExternalLink, RefreshCw, Sparkles } from 'lucide-react'
import { apiFetch } from '@/lib/api'
import { PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'

interface LicenseStatus {
  valid: boolean
  plan: 'annual' | 'lifetime' | null
  status: string | null
  expiresAt: string | null
  cancelAtPeriodEnd?: boolean
  reason?: string
  checkedAtMs: number
}

interface CatalogSyncState {
  baseUrl: string
  appliedVersion: string | null
  appliedTier: string | null
  lastSyncMs: number | null
  lastError: string | null
}

interface PremiumStatus {
  hasKey: boolean
  maskedKey: string | null
  license: LicenseStatus | null
  catalog: CatalogSyncState
  siteUrl: string
}

const PLAN_LABEL: Record<string, string> = {
  annual: 'Premium 年付',
  lifetime: 'Premium 终身',
}

function fmtWhen(ms: number | null): string {
  if (!ms) return '从未'
  return new Date(ms).toLocaleString()
}

function fmtDate(iso: string | null): string {
  if (!iso) return ''
  return new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })
}

export default function PremiumPage() {
  const queryClient = useQueryClient()
  const [keyInput, setKeyInput] = useState('')

  const { data, isLoading } = useQuery<PremiumStatus>({
    queryKey: ['premium'],
    queryFn: () => apiFetch('/api/premium'),
  })

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['premium'] })
    // A sync may have changed the model list and quirks.
    queryClient.invalidateQueries({ queryKey: ['models'] })
  }

  const activate = useMutation({
    mutationFn: (key: string) =>
      apiFetch('/api/premium/key', { method: 'POST', body: JSON.stringify({ key }) }),
    onSuccess: () => {
      setKeyInput('')
      invalidate()
    },
  })

  const removeKey = useMutation({
    mutationFn: () => apiFetch('/api/premium/key', { method: 'DELETE' }),
    onSuccess: invalidate,
  })

  const syncNow = useMutation({
    mutationFn: () => apiFetch('/api/premium/sync', { method: 'POST' }),
    onSuccess: invalidate,
  })

  const openPortal = useMutation({
    mutationFn: () => apiFetch<{ url: string }>('/api/premium/portal', { method: 'POST' }),
    onSuccess: ({ url }) => {
      window.open(url, '_blank', 'noopener')
    },
  })

  if (isLoading || !data) {
    return (
      <div>
        <PageHeader title="Premium" description="让每台设备都能拿到实时模型目录。" />
        <p className="text-sm text-muted-foreground">加载中…</p>
      </div>
    )
  }

  const { hasKey, maskedKey, license, catalog, siteUrl } = data
  const live = catalog.appliedTier === 'live'
  const licensed = hasKey && license?.valid

  return (
    <div>
      <PageHeader
        title="Premium"
        description="让每台设备都能拿到实时模型目录。"
        actions={
          <Button variant="outline" size="sm" onClick={() => syncNow.mutate()} disabled={syncNow.isPending}>
            <RefreshCw className={syncNow.isPending ? 'animate-spin' : ''} />
            {syncNow.isPending ? '同步中…' : '检查更新'}
          </Button>
        }
      />

      <div className="space-y-8">
        {/* Catalog feed state */}
        <section>
          <h2 className="text-sm font-medium mb-3">目录源</h2>
          <div className="rounded-3xl border bg-card p-5">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
              <div className="flex items-center gap-2">
                <span className={`inline-block size-2 rounded-full ${live ? 'bg-emerald-500' : 'bg-muted-foreground/40'}`} />
                <span className="text-sm font-medium">{live ? '实时源' : '月度快照'}</span>
                <Badge variant="outline" className="font-mono text-[11px]">
                  {catalog.appliedVersion ?? '内置'}
                </Badge>
              </div>
              <span className="text-xs text-muted-foreground">上次检查：{fmtWhen(catalog.lastSyncMs)}</span>
            </div>
            <p className="text-xs text-muted-foreground mt-3">
              {live
                ? '新的免费模型、额度变化和 quirks 修复会在发布后数小时内同步到这里。应用每天自动检查两次，无需手动操作。'
                : '免费版使用月度快照目录，每天自动检查两次。升级 Premium 后会切换到实时源，通常每 2 到 3 天更新一次。'}
            </p>
            {catalog.lastError && (
              <p className="text-destructive text-xs mt-2">最近一次同步问题：{catalog.lastError}</p>
            )}
          </div>
        </section>

        {/* License */}
        <section>
          <h2 className="text-sm font-medium mb-3">许可证</h2>
          {hasKey ? (
            <div className="rounded-3xl border bg-card p-5 space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-mono text-sm">{maskedKey}</span>
                {licensed ? (
                  <Badge className="bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-transparent">
                    {PLAN_LABEL[license?.plan ?? ''] ?? 'Premium'}
                  </Badge>
                ) : (
                  <Badge variant="outline" className="text-destructive border-destructive/40">
                    {license?.reason === 'expired' ? '已过期' : '未激活'}
                  </Badge>
                )}
              </div>

              <p className="text-xs text-muted-foreground">
                {licensed && license?.plan === 'lifetime' && '终身许可证：永久有效。'}
                {licensed && license?.plan === 'annual' && !license.cancelAtPeriodEnd && license.expiresAt &&
                  `将于 ${fmtDate(license.expiresAt)} 续费。`}
                {licensed && license?.plan === 'annual' && license.cancelAtPeriodEnd && license.expiresAt &&
                  `不会续费。Premium 有效期到 ${fmtDate(license.expiresAt)}，之后此安装将回退到免费月度目录。`}
                {!licensed &&
                  '这个 Key 已不再有效。应用仍可继续使用免费月度目录。'}
              </p>

              <div className="flex flex-wrap items-center gap-2">
                <Button variant="outline" size="sm" onClick={() => openPortal.mutate()} disabled={openPortal.isPending}>
                  <ExternalLink />
                  {openPortal.isPending ? '打开中…' : '管理订阅'}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => removeKey.mutate()}
                  disabled={removeKey.isPending}
                  className="text-muted-foreground"
                >
                  从这台设备移除 Key
                </Button>
              </div>
              <p className="text-[11px] text-muted-foreground">
                “管理订阅”会打开 Stripe 账单门户，你可以取消订阅、更新银行卡或下载发票。
                从设备移除 Key 只会停用当前设备，不会影响你的购买记录。
              </p>
              {openPortal.isError && (
                <p className="text-destructive text-xs">{(openPortal.error as Error).message}</p>
              )}
            </div>
          ) : (
            <div className="rounded-3xl border bg-card p-5 space-y-4">
              <form
                className="flex flex-wrap items-end gap-3"
                onSubmit={(e) => {
                  e.preventDefault()
                  if (keyInput.trim()) activate.mutate(keyInput.trim())
                }}
              >
                <div className="space-y-1.5 flex-1 min-w-[260px]">
                  <Label className="text-xs">许可证 Key</Label>
                  <Input
                    value={keyInput}
                    onChange={(e) => setKeyInput(e.target.value)}
                    placeholder="fla_XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX"
                    className="font-mono text-xs"
                    autoComplete="off"
                  />
                </div>
                <Button type="submit" size="sm" disabled={!keyInput.trim() || activate.isPending}>
                  {activate.isPending ? '激活中…' : '激活'}
                </Button>
              </form>
              {activate.isError && (
                <p className="text-destructive text-xs">{(activate.error as Error).message}</p>
              )}
              <p className="text-xs text-muted-foreground">
                你的 Key 会出现在购买邮件和支付完成页。如果找不到了，可以去{' '}
                <a className="underline hover:text-foreground" href={`${siteUrl}/manage.html`} target="_blank" rel="noopener noreferrer">
                  官网找回
                </a>
                .
              </p>
            </div>
          )}
        </section>

        {/* Upsell, only when not licensed */}
        {!licensed && (
          <section>
            <div className="rounded-3xl border bg-card p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <Sparkles className="size-4 mt-0.5 text-muted-foreground" />
                <div>
                  <p className="text-sm font-medium">每年 19 美元，启用实时目录</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    新的免费模型一上线就能用，不必等到每月 1 号。一个 Key 覆盖所有设备，可随时取消；路由器本体始终免费。
                  </p>
                </div>
              </div>
              <a
                href={`${siteUrl}/#pricing`}
                target="_blank"
                rel="noopener noreferrer"
                className="shrink-0"
              >
                <Button size="sm">
                  升级 Premium
                  <ExternalLink />
                </Button>
              </a>
            </div>
          </section>
        )}
      </div>
    </div>
  )
}
