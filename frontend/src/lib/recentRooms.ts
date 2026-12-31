/** The rooms this browser has been in, for the start page. */
import { storage } from './storage'

export interface RecentRoom {
  code: string
  name: string
}

const KEY = 'lf-recent'
const MOST = 5

export function recentRooms(): RecentRoom[] {
  const list = storage(() => JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown)
  return Array.isArray(list) ? (list as RecentRoom[]).filter((room) => typeof room?.code === 'string').slice(0, MOST) : []
}

const write = (rooms: RecentRoom[]) => storage(() => localStorage.setItem(KEY, JSON.stringify(rooms.slice(0, MOST))))

export const rememberRoom = ({ code, name }: RecentRoom) =>
  write([{ code, name }, ...recentRooms().filter((room) => room.code !== code)])

export const forgetRooms = (codes: string[]) => write(recentRooms().filter((room) => !codes.includes(room.code)))
