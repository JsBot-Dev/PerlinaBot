export interface PerlinaBotUser {
    user_id: string
    nickname?: string
    sex?: string
    age?: number
}
export interface PerlinaBotGroup {
    group_id: string
    group_name?: string
}
export type Platform = 'SnowLuma' | 'Console'
export interface PerlinaBotPlatform {
    type: Platform | (string & {})
    name: string
}
export type PerlinaBotSession =
    | {
          type: 'Group'
          group: PerlinaBotGroup
      }
    | {
          type: 'Private'
          user: PerlinaBotUser
      }
export interface PerlinaBotMessageTarget {
    platform: PerlinaBotPlatform
    self_id: string
    session: PerlinaBotSession
    message_id: string
}
export interface PerlinaBotSendResult {
    message_id: string
    /** Unix 毫秒时间戳 */
    time: number
}
