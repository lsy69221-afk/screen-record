import * as path from 'path'
import * as fs from 'fs'
import { SessionMeta } from '@screen-record/shared-types'

const OUTPUT_BASE = path.join(__dirname, '../../../../..', 'output', 'sessions')

export class SessionManager {
  list(): SessionMeta[] {
    if (!fs.existsSync(OUTPUT_BASE)) return []

    return fs.readdirSync(OUTPUT_BASE)
      .map(id => {
        const metaPath = path.join(OUTPUT_BASE, id, 'meta.json')
        if (!fs.existsSync(metaPath)) return null
        try {
          return JSON.parse(fs.readFileSync(metaPath, 'utf-8')) as SessionMeta
        } catch {
          return null
        }
      })
      .filter(Boolean) as SessionMeta[]
  }

  get(id: string): SessionMeta | null {
    const metaPath = path.join(OUTPUT_BASE, id, 'meta.json')
    if (!fs.existsSync(metaPath)) return null
    try {
      return JSON.parse(fs.readFileSync(metaPath, 'utf-8'))
    } catch {
      return null
    }
  }
}
