import { useEffect, useState, useCallback } from 'react'
import { supabase, configured } from './supabase.js'

const kc = n => new Intl.NumberFormat('cs-CZ', { style: 'currency', currency: 'CZK', maximumFractionDigits: 0 }).format(n)
const dt = s => new Date(s).toLocaleString('cs-CZ', { weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })
const tm = s => new Date(s).toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' })
const appUrl = () => location.origin + location.pathname
const level = f => f < 0.5 ? ['Volno', 'ok'] : f < 0.8 ? ['Středně plno', 'mid'] : ['Plno', 'full']

export default function App() {
  const [session, setSession] = useState(undefined)
  const [recovery, setRecovery] = useState(false)

  useEffect(() => {
    if (!configured) return
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((e, s) => { setSession(s); if (e === 'PASSWORD_RECOVERY') setRecovery(true) })
    return () => data.subscription.unsubscribe()
  }, [])

  if (!configured) return <Shell><p className="msg">Aplikace ještě není napojená na databázi. Doplňte VITE_SUPABASE_URL a VITE_SUPABASE_KEY.</p></Shell>
  if (session === undefined) return <Shell><p className="msg">Načítám…</p></Shell>
  if (!session) return <Shell><Auth /></Shell>
  if (recovery) return <Shell><NewPassword done={() => setRecovery(false)} /></Shell>
  return <Main user={session.user} />
}

function Shell({ children, right }) {
  return (
    <div className="app">
      <header><div className="logo">Fit <b>with Us</b></div>{right}</header>
      <main>{children}</main>
    </div>
  )
}

function useGyms() {
  const [gyms, setGyms] = useState([])
  useEffect(() => {
    supabase.from('gyms').select('*').order('id').then(({ data }) => setGyms(data || []))
  }, [])
  return gyms
}

function Auth() {
  const gyms = useGyms()
  const [mode, setMode] = useState('login')
  const [f, setF] = useState({ full_name: '', email: '', phone: '', password: '', home_gym_id: '' })
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const set = k => e => setF({ ...f, [k]: e.target.value })

  async function submit(e) {
    e.preventDefault()
    setBusy(true); setMsg(null)
    let error
    if (mode === 'login') {
      ({ error } = await supabase.auth.signInWithPassword({ email: f.email, password: f.password }))
    } else if (mode === 'register') {
      const phone = f.phone.replace(/\s+/g, '')
      if (!/^\+?\d{9,15}$/.test(phone)) { setBusy(false); return setMsg(['err', 'Zadejte platné telefonní číslo, například +420 777 123 456.']) }
      const res = await supabase.auth.signUp({
        email: f.email, password: f.password,
        options: { emailRedirectTo: appUrl(), data: { full_name: f.full_name.trim(), phone, home_gym_id: f.home_gym_id } }
      })
      error = res.error
      if (!error && !res.data.session) setMsg(['ok', 'Hotovo. Poslali jsme vám e-mail, potvrďte v něm registraci a pak se přihlaste.'])
    } else {
      ({ error } = await supabase.auth.resetPasswordForEmail(f.email, { redirectTo: appUrl() }))
      if (!error) setMsg(['ok', 'Pokud u nás účet máte, poslali jsme vám odkaz na nové heslo.'])
    }
    if (error) setMsg(['err', czError(error.message)])
    setBusy(false)
  }

  return (
    <form className="auth" onSubmit={submit}>
      <h1>{mode === 'login' ? 'Přihlášení' : mode === 'register' ? 'Registrace' : 'Zapomenuté heslo'}</h1>
      {mode === 'register' && <>
        <label>Jméno a příjmení<input id="full_name" required value={f.full_name} onChange={set('full_name')} autoComplete="name" /></label>
      </>}
      <label>E-mail<input id="email" type="email" required value={f.email} onChange={set('email')} autoComplete="email" /></label>
      {mode === 'register' && <>
        <label>Telefon<input id="phone" type="tel" required value={f.phone} onChange={set('phone')} autoComplete="tel" placeholder="+420 777 123 456" /></label>
        <label>Moje fitko
          <select id="home_gym_id" required value={f.home_gym_id} onChange={set('home_gym_id')}>
            <option value="">Vyberte pobočku</option>
            {gyms.map(g => <option key={g.id} value={g.id}>{g.city}</option>)}
          </select>
        </label>
      </>}
      {mode !== 'reset' && <label>Heslo<input id="password" type="password" required minLength={8} value={f.password} onChange={set('password')} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} /></label>}
      {msg && <p className={'msg ' + msg[0]}>{msg[1]}</p>}
      <button className="primary" disabled={busy}>{busy ? 'Moment…' : mode === 'login' ? 'Přihlásit se' : mode === 'register' ? 'Vytvořit účet' : 'Poslat odkaz'}</button>
      <div className="links">
        {mode !== 'login' && <button type="button" onClick={() => { setMode('login'); setMsg(null) }}>Mám účet, přihlásit se</button>}
        {mode !== 'register' && <button type="button" onClick={() => { setMode('register'); setMsg(null) }}>Nemám účet, registrovat se</button>}
        {mode === 'login' && <button type="button" onClick={() => { setMode('reset'); setMsg(null) }}>Zapomenuté heslo</button>}
      </div>
    </form>
  )
}

function NewPassword({ done, cancel }) {
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  async function save(e) {
    e.preventDefault()
    if (pw !== pw2) return setMsg(['err', 'Hesla se neshodují.'])
    setBusy(true)
    const { error } = await supabase.auth.updateUser({ password: pw })
    setBusy(false)
    if (error) return setMsg(['err', czError(error.message)])
    done()
  }
  return (
    <form className="auth" onSubmit={save}>
      <h1>Nové heslo</h1>
      <label>Nové heslo<input type="password" required minLength={8} value={pw} onChange={e => setPw(e.target.value)} autoComplete="new-password" /></label>
      <label>Nové heslo znovu<input type="password" required minLength={8} value={pw2} onChange={e => setPw2(e.target.value)} autoComplete="new-password" /></label>
      {msg && <p className={'msg ' + msg[0]}>{msg[1]}</p>}
      <div className="actions"><button className="primary" disabled={busy}>{busy ? 'Moment…' : 'Uložit heslo'}</button>{cancel && <button type="button" onClick={cancel}>Zrušit</button>}</div>
    </form>
  )
}

function czError(m) {
  if (/Invalid login/i.test(m)) return 'Špatný e-mail nebo heslo.'
  if (/already registered/i.test(m)) return 'Tento e-mail už je zaregistrovaný. Zkuste se přihlásit.'
  if (/Email not confirmed/i.test(m)) return 'Nejdřív potvrďte registraci odkazem z e-mailu.'
  if (/should be different/i.test(m)) return 'Nové heslo musí být jiné než staré.'
  if (/Password should be/i.test(m)) return 'Heslo musí mít aspoň 8 znaků.'
  return m
}

function Main({ user }) {
  const gyms = useGyms()
  const [tab, setTab] = useState(() => ['home', 'gyms', 'me'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'home')
  const [profile, setProfile] = useState(null)
  const [occ, setOcc] = useState({})

  const loadProfile = useCallback(async () => {
    const { data } = await supabase.from('profiles').select('*').eq('id', user.id).single()
    setProfile(data)
  }, [user.id])

  const loadOcc = useCallback(async () => {
    const { data } = await supabase.rpc('gym_occupancy')
    setOcc(Object.fromEntries((data || []).map(r => [r.gym_id, r])))
  }, [])

  useEffect(() => { loadProfile(); loadOcc(); const t = setInterval(loadOcc, 60000); return () => clearInterval(t) }, [loadProfile, loadOcc])
  useEffect(() => { location.hash = tab; document.querySelector('main')?.scrollTo(0, 0) }, [tab])

  const tabs = [
    ['home', 'Obsazenost', <path key="a" d="M4 20V10M10 20V4M16 20v-8M22 20H2" />],
    ['gyms', 'Pobočky', <g key="b"><path d="M12 21s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12z" /><circle cx="12" cy="9" r="2.5" /></g>],
    ['me', 'Profil', <g key="c"><circle cx="12" cy="8" r="4" /><path d="M4 21c1-4.5 4.5-6 8-6s7 1.5 8 6" /></g>],
  ]

  return (
    <div className="app">
      <header><div className="logo">Fit <b>with Us</b></div></header>
      <main>
        {tab === 'home' && <Home gyms={gyms} occ={occ} profile={profile} onGym={async id => {
          await supabase.from('profiles').update({ home_gym_id: id }).eq('id', user.id); loadProfile()
        }} />}
        {tab === 'gyms' && <Gyms gyms={gyms} occ={occ} />}
        {tab === 'me' && <Profile user={user} profile={profile} gyms={gyms} reload={loadProfile} />}
      </main>
      <nav>
        {tabs.map(([k, label, icon]) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
            <svg viewBox="0 0 24 24">{icon}</svg>{label}
          </button>
        ))}
      </nav>
    </div>
  )
}

function Home({ gyms, occ, profile, onGym }) {
  const gymId = profile?.home_gym_id || gyms[0]?.id
  const gym = gyms.find(g => g.id === gymId)
  const o = occ[gymId]
  const [hourly, setHourly] = useState([])

  useEffect(() => {
    if (!gymId) return
    supabase.rpc('gym_hourly', { p_gym_id: gymId }).then(({ data }) => setHourly(data || []))
  }, [gymId])

  if (!gym) return <p className="msg">Načítám…</p>
  const f = o ? o.people / o.capacity : 0
  const [txt, cls] = level(f)
  const openH = parseInt(gym.opens_at), closeH = parseInt(gym.closes_at)
  const hours = hourly.filter(h => h.hour >= openH && h.hour < closeH)
  const max = Math.max(gym.capacity * 0.3, ...hours.map(h => +h.avg_people))
  const now = new Date().getHours()
  const later = hours.filter(h => h.hour > now)
  const best = later.length ? later.reduce((a, b) => +b.avg_people < +a.avg_people ? b : a) : null

  return (
    <section>
      <label className="note" htmlFor="gymSel">Moje fitko</label>
      <select id="gymSel" value={gymId} onChange={e => onGym(+e.target.value)}>
        {gyms.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
      </select>
      <div className="big">
        <div className="num">{o ? o.people : '–'}<small> lidí</small></div>
        <div><span className={'pill ' + cls}>{txt}</span><div className="note">z kapacity {gym.capacity} · právě teď</div></div>
      </div>
      <div className="meter"><i className={cls} style={{ width: Math.min(100, f * 100) + '%' }} /></div>

      <h2>Obvyklý průběh dne</h2>
      {hours.some(h => +h.avg_people > 0) ? <>
        <div className="chart">
          {hours.map(h => (
            <div key={h.hour} className={h.hour === now ? 'now' : ''} title={`${h.hour}:00 · průměrně ${h.avg_people} lidí`}>
              <span style={{ height: Math.max(3, (h.avg_people / max) * 100) + '%' }} />
            </div>
          ))}
        </div>
        <div className="hrs">{hours.map(h => <div key={h.hour}>{h.hour % 3 === 0 ? h.hour : ''}</div>)}</div>
        {best && <div className="tip">Dnes bývá nejvolněji kolem {best.hour}:00.</div>}
      </> : <div className="tip">Graf se začne kreslit, jakmile budeme mít první týdny návštěv.</div>}
      <p className="note">Otevřeno {gym.opens_at.slice(0, 5)} – {gym.closes_at.slice(0, 5)}</p>
    </section>
  )
}

function Gyms({ gyms, occ }) {
  return (
    <section>
      <h1>Všechna fitka</h1>
      <p className="note">Kolik lidí právě cvičí na každé pobočce</p>
      {gyms.map(g => {
        const o = occ[g.id], f = o ? o.people / o.capacity : 0, [txt, cls] = level(f)
        return (
          <div className="gym" key={g.id}>
            <div><div className="n">{g.city}</div><div className="c">{txt} · {o?.people ?? 0} z {g.capacity}</div></div>
            <div className="bar"><i className={cls} style={{ width: Math.min(100, f * 100) + '%' }} /></div>
            <div className="p">{Math.round(f * 100)} %</div>
          </div>
        )
      })}
    </section>
  )
}

function Profile({ user, profile, gyms, reload }) {
  const [card, setCard] = useState(undefined)
  const [balance, setBalance] = useState(null)
  const [tx, setTx] = useState([])
  const [visits, setVisits] = useState([])
  const [edit, setEdit] = useState(false)
  const [pwd, setPwd] = useState(false)

  useEffect(() => {
    supabase.from('member_cards').select('*').eq('active', true).maybeSingle().then(({ data }) => setCard(data))
    supabase.from('my_credit').select('balance').maybeSingle().then(({ data }) => setBalance(data ? +data.balance : 0))
    supabase.from('credit_transactions').select('*').order('created_at', { ascending: false }).limit(20).then(({ data }) => setTx(data || []))
    supabase.from('check_ins').select('*').order('checked_in_at', { ascending: false }).limit(10).then(({ data }) => setVisits(data || []))
  }, [])

  if (!profile) return <p className="msg">Načítám…</p>
  const city = id => gyms.find(g => g.id === id)?.city || ''
  const month = new Date(); month.setDate(1); month.setHours(0, 0, 0, 0)
  const monthVisits = visits.filter(v => new Date(v.checked_in_at) >= month).length

  return (
    <section>
      <h1>Ahoj, {profile.full_name.split(' ')[0] || 'vítejte'}</h1>

      <div className="credit">
        <div className="note">Stav kreditu</div>
        <div className="amt">{balance === null ? '–' : kc(balance)}</div>
        <div className="note">Kredit si dobijete na recepci kteréhokoli fitka.</div>
      </div>

      <div className="cardm">
        <div className="t">Členská karta</div>
        {card === undefined ? <div className="cn">…</div>
          : card ? <><div className="cn">{card.card_number}</div><div>Pípněte kartou na recepci při příchodu.</div></>
          : <div>Kartu vám přiřadí recepce při první návštěvě. Stačí říct svůj e-mail nebo telefon.</div>}
      </div>

      <div className="kv">
        <div><b>{monthVisits}</b><span>návštěv tento měsíc</span></div>
        <div><b>{city(profile.home_gym_id) || '–'}</b><span>moje fitko</span></div>
      </div>

      <h2>Pohyby na kreditu</h2>
      {tx.length ? tx.map(t => (
        <div className="row" key={t.id}>
          <div>{t.description}<div className="s">{dt(t.created_at)}{t.gym_id ? ' · ' + city(t.gym_id) : ''}</div></div>
          <div className={'r ' + (t.amount > 0 ? 'plus' : '')}>{t.amount > 0 ? '+' : ''}{kc(t.amount)}</div>
        </div>
      )) : <p className="note">Zatím žádné pohyby.</p>}

      <h2>Poslední návštěvy</h2>
      {visits.length ? visits.map(v => (
        <div className="row" key={v.id}>
          <div>{dt(v.checked_in_at)}<div className="s">{city(v.gym_id)}</div></div>
          <div className="r">{v.checked_out_at ? `${tm(v.checked_in_at)} – ${tm(v.checked_out_at)}` : 'právě tady'}</div>
        </div>
      )) : <p className="note">Zatím žádné návštěvy.</p>}

      <h2>Moje údaje</h2>
      {pwd ? <NewPassword done={() => setPwd(false)} cancel={() => setPwd(false)} /> : edit ? <EditProfile profile={profile} done={() => { setEdit(false); reload() }} /> : <>
        <div className="row"><div>Jméno</div><div className="r">{profile.full_name}</div></div>
        <div className="row"><div>E-mail</div><div className="r">{user.email}</div></div>
        <div className="row"><div>Telefon</div><div className="r">{profile.phone}</div></div>
        <div className="actions">
          <button onClick={() => setEdit(true)}>Upravit údaje</button>
          <button onClick={() => setPwd(true)}>Změnit heslo</button>
          <button onClick={() => supabase.auth.signOut()}>Odhlásit se</button>
        </div>
      </>}
    </section>
  )
}

function EditProfile({ profile, done }) {
  const [f, setF] = useState({ full_name: profile.full_name, phone: profile.phone })
  const [err, setErr] = useState(null)
  async function save(e) {
    e.preventDefault()
    const phone = f.phone.replace(/\s+/g, '')
    if (!/^\+?\d{9,15}$/.test(phone)) return setErr('Zadejte platné telefonní číslo.')
    const { error } = await supabase.from('profiles').update({ full_name: f.full_name.trim(), phone }).eq('id', profile.id)
    if (error) return setErr(error.message)
    done()
  }
  return (
    <form className="auth" onSubmit={save}>
      <label>Jméno a příjmení<input id="edit_name" required value={f.full_name} onChange={e => setF({ ...f, full_name: e.target.value })} /></label>
      <label>Telefon<input id="edit_phone" type="tel" required value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} /></label>
      {err && <p className="msg err">{err}</p>}
      <div className="actions"><button className="primary">Uložit</button><button type="button" onClick={done}>Zrušit</button></div>
    </form>
  )
}
