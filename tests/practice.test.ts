import { describe, expect, it } from 'vitest'
import { loadPractice } from '../src/main/content'
import { checkPractice } from '@shared/practice'

describe('practice content', () => {
  it('has only legal positions and moves', () => expect(checkPractice(loadPractice('content'))).toEqual([]))
})
