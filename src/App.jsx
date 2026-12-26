import { useEffect, useState } from 'react';
import { supabase } from './supabase';
import {
  Bell, CalendarDays, Clock3, FileText, LogOut,
  UserCircle, Menu, X, CheckCircle2, AlertCircle,
  RefreshCw, ShieldCheck
} from 'lucide-react';
import './App.css';

function indiaDate() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date());

  const values = Object.fromEntries(parts.map(p => [p.type, p.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function indiaMonth() {
  return indiaDate().slice(0, 7);
}

function formatDate(value) {
  if (!value) return '—';
  return new Date(`${value}T00:00:00`).toLocaleDateString('en-IN', {
    day: '2-digit', month: 'short', year: 'numeric'
  });
}

function formatTime(value) {
  if (!value) return '—';
  return new Date(value).toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  });
}

export default function App() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState('Leave');
  const [menuOpen, setMenuOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  const [leaveRequests, setLeaveRequests] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [attendanceMonth, setAttendanceMonth] = useState(indiaMonth());

  const [leaveCategory, setLeaveCategory] = useState('Normal');
  const [leaveDuration, setLeaveDuration] = useState('Full Day');
  const [fromDate, setFromDate] = useState(indiaDate());
  const [toDate, setToDate] = useState(indiaDate());
  const [reason, setReason] = useState('');
  const [leaveBusy, setLeaveBusy] = useState(false);

  function notify(text, isError = false) {
    setMessage(isError ? '' : text);
    setError(isError ? text : '');
    window.setTimeout(() => {
      setMessage('');
      setError('');
    }, 5000);
  }

  async function loadProfile(user) {
    if (!user) {
      setProfile(null);
      setLoading(false);
      return;
    }

    const { data, error: profileError } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .single();

    if (profileError || !data) {
      setProfile(null);
      notify('Your member profile could not be loaded. Please contact the administrator.', true);
    } else {
      setProfile(data);
    }
    setLoading(false);
  }

  useEffect(() => {
    let mounted = true;

    supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      const currentSession = data.session;
      setSession(currentSession);
      if (currentSession?.user) await loadProfile(currentSession.user);
      else setLoading(false);
    });

    const { data: authListener } = supabase.auth.onAuthStateChange(
      (_event, currentSession) => {
        if (!mounted) return;
        setSession(currentSession);
        if (!currentSession) {
          setProfile(null);
          setLoading(false);
        } else {
          setLoading(true);
          window.setTimeout(() => {
            if (mounted) loadProfile(currentSession.user);
          }, 0);
        }
      }
    );

    return () => {
      mounted = false;
      authListener.subscription.unsubscribe();
    };
  }, []);

  async function signIn(event) {
    event.preventDefault();
    setAuthBusy(true);
    setError('');
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password
    });
    setAuthBusy(false);
    if (signInError) notify(signInError.message, true);
  }

  async function resetPassword() {
    if (!email.trim()) {
      notify('Enter your email address first.', true);
      return;
    }
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(
      email.trim()
    );
    if (resetError) notify(resetError.message, true);
    else notify('Password reset instructions have been sent if the email is registered.');
  }

  async function signOut() {
    await supabase.auth.signOut();
    setSession(null);
    setProfile(null);
    setPage('Leave');
  }

  async function loadLeaveRequests() {
    if (!session?.user?.id) return;
    const { data, error: loadError } = await supabase
      .from('leave_requests')
      .select('*')
      .eq('member_id', session.user.id)
      .order('created_at', { ascending: false });

    if (loadError) notify(loadError.message, true);
    else setLeaveRequests(data || []);
  }

  async function submitLeave(event) {
    event.preventDefault();

    if (!fromDate || !toDate || !reason.trim()) {
      notify('Please complete all leave request fields.', true);
      return;
    }
    if (toDate < fromDate) {
      notify('The end date cannot be earlier than the start date.', true);
      return;
    }
    if (leaveDuration !== 'Full Day' && fromDate !== toDate) {
      notify('Half-day leave must be for one date only. Select the same start and end date.', true);
      return;
    }

    setLeaveBusy(true);
    const { data, error: insertError } = await supabase
      .from('leave_requests')
      .insert({
        member_id: session.user.id,
        from_date: fromDate,
        to_date: toDate,
        reason: reason.trim(),
        status: 'Pending',
        leave_category: leaveCategory,
        leave_duration: leaveDuration
      })
      .select()
      .single();

    setLeaveBusy(false);

    if (insertError) {
      notify(`Could not submit leave request: ${insertError.message}`, true);
      return;
    }

    setLeaveRequests(current => [data, ...current]);
    setReason('');
    notify('Your leave request has been sent to the administrator.');
  }

  async function loadNotifications() {
    if (!session?.user?.id) return;
    const { data, error: loadError } = await supabase
      .from('leave_notifications')
      .select('*')
      .eq('member_id', session.user.id)
      .order('created_at', { ascending: false })
      .limit(50);

    if (loadError) {
      console.error('Notification loading failed:', loadError.message);
    } else {
      setNotifications(data || []);
    }
  }

  async function markNotificationRead(item) {
    const { error: updateError } = await supabase
      .from('leave_notifications')
      .update({ is_read: true })
      .eq('id', item.id)
      .eq('member_id', session.user.id);

    if (updateError) {
      notify(updateError.message, true);
      return;
    }

    setNotifications(current =>
      current.map(row => row.id === item.id ? { ...row, is_read: true } : row)
    );
  }

  async function markAllRead() {
    const unreadIds = notifications.filter(item => !item.is_read).map(item => item.id);
    if (!unreadIds.length) return;

    const { error: updateError } = await supabase
      .from('leave_notifications')
      .update({ is_read: true })
      .in('id', unreadIds)
      .eq('member_id', session.user.id);

    if (updateError) notify(updateError.message, true);
    else setNotifications(current => current.map(item => ({ ...item, is_read: true })));
  }

  async function loadAttendance() {
    if (!session?.user?.id || !/^\d{4}-\d{2}$/.test(attendanceMonth)) return;

    const [year, month] = attendanceMonth.split('-').map(Number);
    const firstDay = `${attendanceMonth}-01`;
    const lastDay = `${attendanceMonth}-${String(new Date(year, month, 0).getDate()).padStart(2, '0')}`;

    const { data, error: loadError } = await supabase
      .from('member_attendance')
      .select('id, attendance_date, status, marked_at, punch_in_at, punch_out_at, punch_out_type')
      .gte('attendance_date', firstDay)
      .lte('attendance_date', lastDay)
      .order('attendance_date', { ascending: false });

    if (loadError) notify(loadError.message, true);
    else setAttendance(data || []);
  }

  useEffect(() => {
    if (!session?.user?.id || profile?.role !== 'member') return;

    loadLeaveRequests();
    loadNotifications();

    const refresh = window.setInterval(() => {
      loadNotifications();
      if (page === 'Leave') loadLeaveRequests();
    }, 30000);

    return () => window.clearInterval(refresh);
  }, [session?.user?.id, profile?.role, page]);

  useEffect(() => {
    if (page === 'Attendance' && profile?.role === 'member') {
      loadAttendance();
    }
  }, [page, attendanceMonth, profile?.role, session?.user?.id]);

  function openPage(name) {
    setPage(name);
    setMenuOpen(false);
  }

  const unreadCount = notifications.filter(item => !item.is_read).length;

  if (loading) {
    return <div className="loading-screen"><div className="loader" />Loading member account…</div>;
  }

  if (!session) {
    return (
      <main className="login-page">
        <section className="login-card">
          <div className="brand-mark"><ShieldCheck size={30} /></div>
          <p className="eyebrow">EDITORIAL TEAM</p>
          <h1>Member Portal</h1>
          <p className="muted">Sign in to access your leave, attendance and account details.</p>

          <form onSubmit={signIn} className="login-form">
            <label>Email address
              <input type="email" value={email} onChange={e => setEmail(e.target.value)} required autoComplete="username" />
            </label>
            <label>Password
              <input type="password" value={password} onChange={e => setPassword(e.target.value)} required autoComplete="current-password" />
            </label>
            <button className="primary-button" disabled={authBusy}>
              {authBusy ? 'Signing in…' : 'Sign in'}
            </button>
          </form>

          <button className="text-button" onClick={resetPassword}>Forgot password?</button>
          {error && <div className="alert error"><AlertCircle size={17} />{error}</div>}
          {message && <div className="alert success">{message}</div>}
          <p className="login-foot">Secure member access</p>
        </section>
      </main>
    );
  }

  if (!profile) {
    return (
      <main className="login-page">
        <section className="login-card">
          <AlertCircle size={34} />
          <h2>Profile unavailable</h2>
          <p className="muted">Your account does not have a readable member profile. Please contact the administrator.</p>
          <button className="primary-button" onClick={signOut}>Sign out</button>
        </section>
      </main>
    );
  }

  if (profile.role !== 'member') {
    return (
      <main className="login-page">
        <section className="login-card">
          <ShieldCheck size={34} />
          <h2>Member access only</h2>
          <p className="muted">This app is for member accounts. Please use the admin website for administrator access.</p>
          <button className="primary-button" onClick={signOut}>Sign out</button>
        </section>
      </main>
    );
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <button className="menu-button" onClick={() => setMenuOpen(!menuOpen)} aria-label="Open menu">
          {menuOpen ? <X /> : <Menu />}
        </button>
        <div className="brand">
          <span className="brand-icon"><ShieldCheck size={21} /></span>
          <span><strong>EDITORIAL TEAM</strong><small>MEMBER PORTAL</small></span>
        </div>
        <button className="icon-button notification-shortcut" onClick={() => openPage('Notifications')} aria-label="Notifications">
          <Bell size={21} />
          {unreadCount > 0 && <i className="notification-dot" />}
        </button>
      </header>

      <div className="layout">
        <aside className={`sidebar ${menuOpen ? 'sidebar-open' : ''}`}>
          <div className="member-mini">
            <div className="avatar"><UserCircle size={28} /></div>
            <div><strong>{profile.full_name || 'Team Member'}</strong><small>{session.user.email}</small></div>
          </div>

          <nav>
            <button className={page === 'Leave' ? 'nav-active' : ''} onClick={() => openPage('Leave')}>
              <FileText size={19} /> Leave requests
            </button>
            <button className={page === 'Notifications' ? 'nav-active' : ''} onClick={() => openPage('Notifications')}>
              <Bell size={19} /> Notifications
              {unreadCount > 0 && <span className="nav-count">{unreadCount}</span>}
            </button>
            <button className={page === 'Attendance' ? 'nav-active' : ''} onClick={() => openPage('Attendance')}>
              <CalendarDays size={19} /> Attendance history
            </button>
            <button className={page === 'Profile' ? 'nav-active' : ''} onClick={() => openPage('Profile')}>
              <UserCircle size={19} /> My profile
            </button>
          </nav>

          <button className="logout-button" onClick={signOut}><LogOut size={18} /> Sign out</button>
        </aside>

        <main className="main-content">
          <div className="welcome-row">
            <div>
              <p className="eyebrow">MEMBER WORKSPACE</p>
              <h1>{page === 'Leave' ? 'Leave requests' : page === 'Notifications' ? 'Notifications' : page === 'Attendance' ? 'Attendance history' : 'My profile'}</h1>
              <p className="muted">Welcome, {profile.full_name || 'Team Member'}.</p>
            </div>
            <div className="today-chip"><Clock3 size={16} /> {formatDate(indiaDate())}</div>
          </div>

          {error && <div className="alert error"><AlertCircle size={17} />{error}</div>}
          {message && <div className="alert success"><CheckCircle2 size={17} />{message}</div>}

          {page === 'Leave' && (
            <div className="content-grid">
              <section className="panel">
                <div className="panel-heading">
                  <div><h2>Apply for leave</h2><p className="muted">Submit a normal or emergency leave request.</p></div>
                  <FileText size={22} />
                </div>

                <form className="form-grid" onSubmit={submitLeave}>
                  <label>Leave category
                    <select value={leaveCategory} onChange={e => setLeaveCategory(e.target.value)}>
                      <option value="Normal">Normal leave</option>
                      <option value="Emergency">Emergency leave</option>
                    </select>
                  </label>

                  <label>Leave duration
                    <select value={leaveDuration} onChange={e => setLeaveDuration(e.target.value)}>
                      <option value="Full Day">Full day</option>
                      <option value="First Half">First half</option>
                      <option value="Second Half">Second half</option>
                    </select>
                  </label>

                  <label>From date
                    <input type="date" min={indiaDate()} value={fromDate} onChange={e => {
                      setFromDate(e.target.value);
                      if (leaveDuration !== 'Full Day') setToDate(e.target.value);
                    }} required />
                  </label>

                  <label>To date
                    <input type="date" min={fromDate || indiaDate()} value={toDate} onChange={e => setToDate(e.target.value)} required disabled={leaveDuration !== 'Full Day'} />
                  </label>

                  <label className="full-width">Reason for leave
                    <textarea rows="4" value={reason} onChange={e => setReason(e.target.value)} placeholder="Enter the reason for your leave…" required />
                  </label>

                  <p className="form-hint full-width">You can select today's date for a same-day leave request. Half-day leave must be for one date.</p>
                  <button className="primary-button full-width" disabled={leaveBusy}>
                    {leaveBusy ? 'Submitting…' : 'Submit leave request'}
                  </button>
                </form>
              </section>

              <section className="panel">
                <div className="panel-heading">
                  <div><h2>My leave history</h2><p className="muted">Track your submitted requests and decisions.</p></div>
                  <button className="small-icon-button" onClick={loadLeaveRequests} aria-label="Refresh leave history"><RefreshCw size={17} /></button>
                </div>

                {leaveRequests.length === 0 ? <div className="empty-state">No leave requests yet.</div> : (
                  <div className="request-list">
                    {leaveRequests.map(item => (
                      <article className="request-card" key={item.id}>
                        <div className="request-top">
                          <strong>{item.leave_category || 'Normal'} · {item.leave_duration || 'Full Day'}</strong>
                          <span className={`status status-${String(item.status || 'Pending').toLowerCase()}`}>{item.status || 'Pending'}</span>
                        </div>
                        <p>{formatDate(item.from_date)}{item.to_date !== item.from_date ? ` – ${formatDate(item.to_date)}` : ''}</p>
                        <p className="muted">{item.reason}</p>
                        {item.admin_message && <p className="admin-message">Admin message: {item.admin_message}</p>}
                      </article>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {page === 'Notifications' && (
            <section className="panel">
              <div className="panel-heading">
                <div><h2>Leave updates</h2><p className="muted">Approval and rejection messages from the administrator.</p></div>
                <button className="secondary-button" onClick={markAllRead} disabled={unreadCount === 0}>Mark all read</button>
              </div>
              {notifications.length === 0 ? <div className="empty-state">No notifications yet. Updates about your leave requests will appear here.</div> : (
                <div className="notification-list">
                  {notifications.map(item => (
                    <article key={item.id} className={`notification-card ${item.is_read ? '' : 'unread'}`}>
                      <div className="notification-symbol"><Bell size={19} /></div>
                      <div className="notification-body">
                        <strong>{item.title}</strong>
                        <p>{item.message}</p>
                        <small>{new Date(item.created_at).toLocaleString('en-IN')}</small>
                      </div>
                      {!item.is_read && <button className="text-button" onClick={() => markNotificationRead(item)}>Mark read</button>}
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}

          {page === 'Attendance' && (
            <section className="panel">
              <div className="panel-heading attendance-heading">
                <div><h2>My attendance</h2><p className="muted">Your saved attendance records only.</p></div>
                <label className="month-picker">Select month
                  <input type="month" value={attendanceMonth} onChange={e => setAttendanceMonth(e.target.value)} />
                </label>
              </div>
              {attendance.length === 0 ? <div className="empty-state">No attendance records found for this month.</div> : (
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>Date</th><th>Status</th><th>Punch in</th><th>Punch out</th></tr></thead>
                    <tbody>
                      {attendance.map(item => (
                        <tr key={item.id}>
                          <td>{formatDate(item.attendance_date)}</td>
                          <td><span className="status status-neutral">{item.status || '—'}</span></td>
                          <td>{formatTime(item.punch_in_at || item.marked_at)}</td>
                          <td>{formatTime(item.punch_out_at)}{item.punch_out_type === 'automatic' && <small className="auto-label">Auto</small>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {page === 'Profile' && (
            <section className="panel profile-panel">
              <div className="profile-avatar"><UserCircle size={48} /></div>
              <h2>{profile.full_name || 'Team Member'}</h2>
              <p className="muted">Member account details</p>
              <div className="profile-details">
                <div><span>Full name</span><strong>{profile.full_name || '—'}</strong></div>
                <div><span>Email address</span><strong>{session.user.email || '—'}</strong></div>
                <div><span>Account role</span><strong>{profile.role || 'Member'}</strong></div>
                <div><span>User ID</span><strong className="user-id">{session.user.id}</strong></div>
              </div>
              <p className="form-hint">For changes to your name or account details, please contact the administrator.</p>
              <button className="secondary-button" onClick={signOut}><LogOut size={17} /> Sign out</button>
            </section>
          )}

          <footer className="app-footer">EDITORIAL TEAM · Secure Member Portal</footer>
        </main>
      </div>
    </div>
  );
}