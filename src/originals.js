// Vite emits just these 20 bundled originals as hashed public assets.
// Eager imports below resolve URL strings only. Opening the viewer loads one image.
const urls = import.meta.glob(
  '../server/samples/{ronin,gear,road,orbit,still}-{desktop.jpg,laptop.jpg,mobile.jpg,dp.png}',
  {
    eager: true,
    query: '?url',
    import: 'default',
  },
)
export function originalUrl(set, device) {
  const a = set.assets[device]
  const local = set.sample && urls['../server/samples/' + set.id + '-' + device + '.' + a.ext]
  return local || '/api/original/' + encodeURIComponent(set.id) + '/' + device + '?v=' + a.bytes
}
