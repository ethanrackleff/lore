export async function localModel(model, request = fetch) {
  if (
    !/^[a-z0-9][a-z0-9_.-]*(?:\/[a-z0-9_.-]+)?(?::[a-z0-9_.-]+)?$/i.test(model) ||
    /cloud|remote/i.test(model)
  )
    throw Error("Use a local model tag")
  async function api(path, body, signal = AbortSignal.timeout(10000)) {
    const res = await request("http://127.0.0.1:11434/api/" + path, {
      signal,
      redirect: "error",
      method: body ? "POST" : "GET",
      ...(body
        ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
        : {}),
    })
    if (!res.ok || !res.body) throw Error("Local Ollama request failed")
    const chunks = []
    let size = 0
    for await (const chunk of res.body) {
      size += chunk.length
      if (size > 1048576) throw Error("Response too large")
      chunks.push(chunk)
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"))
  }
  if ((await api("status")).cloud?.disabled !== true)
    throw Error("Disable Ollama cloud features on the server")
  const installed = (await api("tags")).models.find(
    (m) => m.name === model || m.name === model + ":latest"
  )
  if (
    !installed ||
    installed.remote_model ||
    installed.remote_host ||
    !/^(?:sha256:)?[a-f0-9]{64}$/.test(installed.digest)
  )
    throw Error("Install a local model with a digest")
  return {
    identity: { name: installed.name, digest: installed.digest },
    chat: (body, signal) =>
      api(
        "chat",
        { ...body, model: installed.name, stream: false, truncate: false },
        signal
      ),
  }
}
