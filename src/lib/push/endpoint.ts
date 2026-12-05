// Which push endpoints the server will post to. A subscription's endpoint
// comes from the browser, so anyone could save any URL; only the browsers'
// own push services are accepted (Chrome/Edge-Android/Opera/Samsung: FCM;
// Firefox: Mozilla autopush; Safari: Apple; Edge on Windows: WNS). Pure, so
// it is tested.

const HOSTS = [/^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, /^([a-z0-9-]+\.)*push\.services\.mozilla\.com$/, /^([a-z0-9-]+\.)*push\.apple\.com$/, /^([a-z0-9-]+\.)*notify\.windows\.com$/];

export function isPushEndpoint(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.port || url.username || url.password) return false;
  const host = url.hostname.toLowerCase();
  return HOSTS.some((h) => h.test(host));
}
