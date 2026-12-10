import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Mail, Wallet } from 'lucide-react'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import { useAppStore } from '../store/useAppStore'

export function LoginPage() {
  const navigate = useNavigate()
  const user = useAppStore((s) => s.user)
  const syncError = useAppStore((s) => s.syncError)

  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (user) {
      navigate('/', { replace: true })
    }
  }, [user, navigate])

  async function handleGoogleLogin() {
    if (!supabase) return
    setLoading(true)
    setError(null)
    setMessage(null)

    const { error: authError } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin,
      },
    })

    if (authError) {
      setError(authError.message)
      setLoading(false)
    }
  }

  async function handleMagicLink(e: FormEvent) {
    e.preventDefault()
    if (!supabase) return
    const trimmed = email.trim()
    if (!trimmed) {
      setError('กรุณากรอกอีเมล Gmail')
      return
    }

    setLoading(true)
    setError(null)
    setMessage(null)

    const { error: otpError } = await supabase.auth.signInWithOtp({
      email: trimmed,
      options: {
        emailRedirectTo: window.location.origin,
      },
    })

    setLoading(false)
    if (otpError) {
      setError(otpError.message)
    } else {
      setMessage('ส่งลิงก์เข้าสู่ระบบไปที่อีเมลแล้ว กรุณาเปิดลิงก์ในกล่องจดหมาย')
    }
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center bg-[#F7F6F3] px-6 py-8">
      <div className="rounded-3xl border border-[#E5E7EB] bg-white p-6 text-center shadow-sm">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#C15F37] text-white shadow-sm">
          <Wallet className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="mt-4 text-xl font-bold text-[#1A1A1A]">กระเป๋าตัง</h1>
        <p className="mt-1 text-xs text-[#4B5563]">
          เข้าสู่ระบบด้วย Gmail เพื่อซิงค์ข้อมูลข้ามอุปกรณ์
        </p>

        {!isSupabaseConfigured ? (
          <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-left text-xs text-amber-900">
            <p className="font-semibold">ยังไม่ได้ตั้งค่า Supabase Environment</p>
            <p className="mt-1 text-amber-800">
              กรุณาเพิ่ม <code>VITE_SUPABASE_URL</code> และ{' '}
              <code>VITE_SUPABASE_ANON_KEY</code> ใน <code>.env.local</code>{' '}
              หรือใน Vercel → Settings → Environment Variables ก่อนใช้งานล็อกอิน
            </p>
          </div>
        ) : (
          <div className="mt-6 space-y-4">
            <button
              type="button"
              disabled={loading}
              onClick={handleGoogleLogin}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#C15F37] px-4 py-3 text-sm font-semibold text-white hover:bg-[#A84D2C] disabled:opacity-60"
            >
              เข้าสู่ระบบด้วย Google (Gmail)
            </button>

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-[#E5E7EB]" />
              <span className="mx-3 shrink-0 text-[11px] text-[#9CA3AF]">
                หรือใช้ Magic Link (สำรองสำหรับ iPhone PWA)
              </span>
              <div className="flex-grow border-t border-[#E5E7EB]" />
            </div>

            <form onSubmit={handleMagicLink} className="space-y-2 text-left">
              <div className="flex gap-2">
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="your-email@gmail.com"
                  required
                  className="flex-1 rounded-xl border border-[#E5E7EB] px-3 py-2 text-xs text-[#1A1A1A] outline-none focus:border-[#C15F37]"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="inline-flex items-center gap-1 rounded-xl border border-[#E5E7EB] bg-gray-50 px-3 py-2 text-xs font-semibold text-[#1A1A1A] hover:bg-orange-50 disabled:opacity-60"
                >
                  <Mail className="h-3.5 w-3.5 text-[#C15F37]" aria-hidden="true" />
                  ส่งลิงก์
                </button>
              </div>
              <p className="text-[11px] text-[#9CA3AF]">
                หมายเหตุ: หากเปิดแอปจากหน้าจอโฮม iPhone แล้วหน้า Google ไม่เด้งกลับ
                สามารถใช้ Magic Link หรือเข้าผ่าน Safari ได้
              </p>
            </form>
          </div>
        )}

        {(error || syncError) && (
          <p className="mt-4 rounded-xl bg-rose-50 p-2.5 text-xs font-medium text-rose-700">
            {error ?? syncError}
          </p>
        )}
        {message && (
          <p className="mt-4 rounded-xl bg-emerald-50 p-2.5 text-xs font-medium text-emerald-800">
            {message}
          </p>
        )}

        <Link
          to="/"
          className="mt-5 inline-block text-xs font-medium text-[#C15F37] hover:underline"
        >
          กลับไปใช้งานแบบออฟไลน์
        </Link>
      </div>
    </div>
  )
}
