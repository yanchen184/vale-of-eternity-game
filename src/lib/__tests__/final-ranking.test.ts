import { describe, expect, it } from 'vitest'
import { getViewerOutcome, rankFinalStandings } from '../final-ranking'

const ranks = (players: Parameters<typeof rankFinalStandings>[0]) =>
  rankFinalStandings(players).map(p => [p.playerId, p.rank])

describe('rankFinalStandings', () => {
  it('分數高者名次在前', () => {
    expect(ranks([
      { playerId: 'a', score: 40, summonedCount: 3 },
      { playerId: 'b', score: 61, summonedCount: 1 },
    ])).toEqual([['b', 1], ['a', 2]])
  })

  it('同分比場上召喚數', () => {
    expect(ranks([
      { playerId: 'a', score: 50, summonedCount: 2 },
      { playerId: 'b', score: 50, summonedCount: 4 },
    ])).toEqual([['b', 1], ['a', 2]])
  })

  it('分數與召喚數都相同則並列，下一名跳號', () => {
    expect(ranks([
      { playerId: 'a', score: 50, summonedCount: 2 },
      { playerId: 'b', score: 50, summonedCount: 2 },
      { playerId: 'c', score: 30, summonedCount: 5 },
    ])).toEqual([['a', 1], ['b', 1], ['c', 3]])
  })

  it('保留傳入的其他欄位', () => {
    expect(rankFinalStandings([{ playerId: 'a', name: '甲', score: 1, summonedCount: 0 }])).toEqual([
      { playerId: 'a', name: '甲', score: 1, summonedCount: 0, rank: 1 },
    ])
  })

  it('不改動傳入的陣列', () => {
    const players = [
      { playerId: 'a', score: 1, summonedCount: 0 },
      { playerId: 'b', score: 2, summonedCount: 0 },
    ]
    rankFinalStandings(players)
    expect(players.map(p => p.playerId)).toEqual(['a', 'b'])
  })
})

describe('getViewerOutcome', () => {
  const standings = (players: Parameters<typeof rankFinalStandings>[0]) => rankFinalStandings(players)
  const twoPlayers = standings([
    { playerId: 'a', score: 61, summonedCount: 3 },
    { playerId: 'b', score: 40, summonedCount: 5 },
  ])

  it('只有一位玩家的單人局是 solo', () => {
    expect(getViewerOutcome(standings([{ playerId: 'a', score: 33, summonedCount: 6 }]), 'a')).toBe('solo')
  })

  it('唯一第一名看到勝利、其他人看到落敗', () => {
    expect(getViewerOutcome(twoPlayers, 'a')).toBe('victory')
    expect(getViewerOutcome(twoPlayers, 'b')).toBe('defeat')
  })

  it('分數與召喚數都相同時雙方都是平手', () => {
    const tied = standings([
      { playerId: 'a', score: 27, summonedCount: 4 },
      { playerId: 'b', score: 27, summonedCount: 4 },
    ])
    expect(getViewerOutcome(tied, 'a')).toBe('tie')
    expect(getViewerOutcome(tied, 'b')).toBe('tie')
  })

  it('三人局並列第一的兩人平手，第三名落敗', () => {
    const three = standings([
      { playerId: 'a', score: 30, summonedCount: 2 },
      { playerId: 'b', score: 30, summonedCount: 2 },
      { playerId: 'c', score: 10, summonedCount: 2 },
    ])
    expect(getViewerOutcome(three, 'a')).toBe('tie')
    expect(getViewerOutcome(three, 'c')).toBe('defeat')
  })

  it('同分但召喚數較多者勝利', () => {
    const byCount = standings([
      { playerId: 'a', score: 50, summonedCount: 2 },
      { playerId: 'b', score: 50, summonedCount: 4 },
    ])
    expect(getViewerOutcome(byCount, 'b')).toBe('victory')
    expect(getViewerOutcome(byCount, 'a')).toBe('defeat')
  })

  it('看畫面的人不在名單內回傳 unknown', () => {
    expect(getViewerOutcome(twoPlayers, 'z')).toBe('unknown')
    expect(getViewerOutcome(twoPlayers, null)).toBe('unknown')
  })
})
