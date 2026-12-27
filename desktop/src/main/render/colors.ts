// Colors for every MP4 Wrenn makes. Plain values, so the tests can use the commands without a window.

/** The ffmpeg filter: convert with BT.709 (ffmpeg's default is the older BT.601) */
export const TO_BT709 = 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p'

/** Labels the file, so phones and browsers, which read HD video as BT.709, show the real colors */
export const BT709_TAGS = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv']
