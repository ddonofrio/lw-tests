// The browser initiates ICE. The server answers on UDP without contacting
// candidate addresses or third-party STUN servers on a player's behalf.
export async function aiChannel(offer, register) {
  const { RTCPeerConnection } = await import('werift')
  const publicIp = process.env.STREET_ROD_ICE_IP
  const peer = new RTCPeerConnection({
    iceLite: true,
    iceServers: [],
    iceUseDefaultStunServer: false,
    iceUseIpv6: false,
    icePortRange: [5180, 5279],
    iceAdditionalHostAddresses: publicIp ? [publicIp] : [],
  })
  const channel = peer.createDataChannel('ai', { negotiated: true, id: 0, ordered: false, maxRetransmits: 0 })
  const link = {
    close() {
      void peer.close().catch(() => {})
    },
    send(packet) {
      if (channel.readyState !== 'open' || channel.bufferedAmount > 8192) return false
      try {
        channel.send(packet)
        return true
      } catch {
        link.close()
        return false
      }
    },
  }
  try {
    if (!register(link)) throw Error('Room closed')
    const sdp = offer.replace(/^a=(?:candidate:.*|end-of-candidates)\r?\n/gm, '')
    await peer.setRemoteDescription({ type: 'offer', sdp })
    await peer.setLocalDescription(await peer.createAnswer())
    return peer.localDescription.sdp
  } catch (error) {
    link.close()
    throw error
  }
}
