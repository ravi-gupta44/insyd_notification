
import axios from 'axios';

const API_BASE = import.meta.env.VITE_API_BASE || 'http://localhost:4000';

export const api = axios.create({
  baseURL: API_BASE
});

export async function getUsers() {
  const { data } = await api.get('/users');
  return data;
}

export async function follow(follower_id, followee_id) {
  return api.post('/follow', { follower_id, followee_id });
}

export async function unfollow(follower_id, followee_id) {
  return api.post('/unfollow', { follower_id, followee_id });
}

export async function createEvent(payload) {
  return api.post('/event', payload);
}

export async function fetchNotifications(userId, limit=50, offset=0) {
  const { data } = await api.get('/notifications', { params: { userId, limit, offset } });
  return data;
}

export function openSSE(userId, onMsg) {
  const base = API_BASE.replace(/\/+$/, '');
  const url = `${base}/stream?userId=${encodeURIComponent(userId)}`;
  const es = new EventSource(url);
  es.onmessage = (e) => {
    try {
      const obj = JSON.parse(e.data);
      onMsg(obj);
    } catch {}
  };
  return es;
}
