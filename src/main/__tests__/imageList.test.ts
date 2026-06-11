import { describe, expect, it } from 'vitest'
import { listCullableImagePaths } from '../imageList'

describe('image list normalization', () => {
  it('ignores external-drive metadata files', () => {
    const paths = listCullableImagePaths(
      ['._DSC0001.JPG', '.DS_Store', 'DSC0001.JPG'],
      '/photos'
    )

    expect(paths).toEqual(['/photos/DSC0001.JPG'])
  })

  it('uses a same-stem JPEG preview instead of counting the RAW pair separately', () => {
    const paths = listCullableImagePaths(
      ['DSC0001.CR3', 'DSC0001.JPG', 'DSC0002.CR3'],
      '/photos'
    )

    expect(paths).toEqual(['/photos/DSC0001.JPG', '/photos/DSC0002.CR3'])
  })

  it('keeps RAW files when no preview exists', () => {
    const paths = listCullableImagePaths(['A001.NEF', 'A002.ARW'], '/photos')

    expect(paths).toEqual(['/photos/A001.NEF', '/photos/A002.ARW'])
  })
})

