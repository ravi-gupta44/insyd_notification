
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { getUsers, follow, unfollow, createEvent, fetchNotifications, openSSE } from './api';

export default function App() {
  const [users, setUsers] = useState([]);
  const [currentUser, setCurrentUser] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [sse, setSse] = useState(null);
  const [postId, setPostId] = useState('');
  const [likeTarget, setLikeTarget] = useState('post:123');
  const [followTarget, setFollowTarget] = useState('');
  const [status, setStatus] = useState('');

  useEffect(() => {
    getUsers().then(setUsers);
  }, []);

  useEffect(() => {
    if (!currentUser) return;
    fetchNotifications(currentUser.id).then(setNotifications);
    const stream = openSSE(currentUser.id, (msg) => {
      if (msg?.type === 'notification') {
        setNotifications((prev) => [msg.payload, ...prev]);
      }
    });
    setSse(stream);
    return () => {
      stream && stream.close();
      setSse(null);
    };
  }, [currentUser]);

  const userById = useMemo(() => {
    const m = new Map();
    users.forEach(u => m.set(String(u.id), u));
    return m;
  }, [users]);

  const doPublish = async () => {
    if (!currentUser) return;
    try {
      await createEvent({
        type: "POST_PUBLISHED",
        actor_id: currentUser.id,
        entity_type: "post",
        entity_id: postId || `post:${Date.now()}`
      });
      setStatus('Published post & fanned out!');
      setPostId('');
    } catch (e) {
      setStatus(e.message);
    }
  };

  const doLike = async () => {
    if (!currentUser) return;
    try {
      await createEvent({
        type: "LIKE_ADDED",
        actor_id: currentUser.id,
        entity_type: "post",
        entity_id: likeTarget
      });
      setStatus('Like event created!');
    } catch (e) {
      setStatus(e.message);
    }
  };

  const doFollow = async () => {
    if (!currentUser || !followTarget) return;
    try {
      await follow(currentUser.id, Number(followTarget));
      setStatus('Followed! The user will be notified.');
    } catch (e) {
      setStatus(e.message);
    }
  };

  const doUnfollow = async () => {
    if (!currentUser || !followTarget) return;
    try {
      await unfollow(currentUser.id, Number(followTarget));
      setStatus('Unfollowed.');
    } catch (e) {
      setStatus(e.message);
    }
  };

  return (
    <div style={{ fontFamily: 'Inter, system-ui, sans-serif', padding: 16, maxWidth: 1000, margin: '0 auto' }}>
      <h1>Insyd Notifications — POC</h1>
      <p style={{ opacity: 0.8 }}>Open two browser windows with different "current users" to see live SSE notifications.</p>

      <section style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        <div style={{ border: '1px solid #ddd', borderRadius: 12, padding: 16 }}>
          <h2>Select Current User</h2>
          <select onChange={(e) => setCurrentUser(users.find(u => String(u.id) === e.target.value))} value={currentUser?.id || ''}>
            <option value="" disabled>Select user</option>
            {users.map(u => <option key={u.id} value={u.id}>{u.id}. {u.name}</option>)}
          </select>

          {currentUser && (
            <div style={{ marginTop: 16 }}>
              <h3>Act as: {currentUser.name}</h3>

              <div style={{ marginTop: 12, padding: 12, border: '1px dashed #ccc', borderRadius: 8 }}>
                <h4>Publish Post</h4>
                <input placeholder="Post ID (optional)" value={postId} onChange={(e) => setPostId(e.target.value)} />
                <button onClick={doPublish} style={{ marginLeft: 8 }}>Publish</button>
              </div>

              <div style={{ marginTop: 12, padding: 12, border: '1px dashed #ccc', borderRadius: 8 }}>
                <h4>Like Something</h4>
                <input placeholder="Target (e.g., post:123)" value={likeTarget} onChange={(e) => setLikeTarget(e.target.value)} />
                <button onClick={doLike} style={{ marginLeft: 8 }}>Like</button>
              </div>

              <div style={{ marginTop: 12, padding: 12, border: '1px dashed #ccc', borderRadius: 8 }}>
                <h4>Follow/Unfollow</h4>
                <select onChange={(e) => setFollowTarget(e.target.value)} value={followTarget}>
                  <option value="" disabled>Select user to follow</option>
                  {users.filter(u => u.id !== currentUser.id).map(u => (
                    <option key={u.id} value={u.id}>{u.id}. {u.name}</option>
                  ))}
                </select>
                <button onClick={doFollow} style={{ marginLeft: 8 }}>Follow</button>
                <button onClick={doUnfollow} style={{ marginLeft: 8 }}>Unfollow</button>
              </div>

              <div style={{ marginTop: 12, color: '#0a0' }}>{status}</div>
            </div>
          )}
        </div>

        <div style={{ border: '1px solid #ddd', borderRadius: 12, padding: 16 }}>
          <h2>Notifications</h2>
          {!currentUser ? <p>Select a user to view notifications.</p> : (
            <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
              {notifications.map(n => (
                <li key={n.id} style={{ padding: 12, borderBottom: '1px solid #eee' }}>
                  <div style={{ fontWeight: 600 }}>{n.title}</div>
                  <div style={{ fontSize: 14, opacity: 0.9 }}>{n.body}</div>
                  <div style={{ fontSize: 12, opacity: 0.6 }}>{new Date(n.created_at).toLocaleString()}</div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
