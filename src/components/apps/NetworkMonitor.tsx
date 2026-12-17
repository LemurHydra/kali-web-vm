import { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, Search, Trash2, X } from 'lucide-react';
import { BACKGROUND_SEEDS } from '../../vm/network';
import type { Packet, PacketSeed } from '../../vm/types';

interface NetworkMonitorProps {
  packets: Packet[];
  onAddPackets: (seeds: PacketSeed[]) => void;
  onClear: () => void;
}

export function NetworkMonitor({ packets, onAddPackets, onClear }: NetworkMonitorProps) {
  const [capturing, setCapturing] = useState(true);
  const [filter, setFilter] = useState('');
  const [selected, setSelected] = useState<number | null>(null);
  const bgIndexRef = useRef(0);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const stickRef = useRef(true);

  useEffect(() => {
    if (!capturing) return;
    const timer = window.setInterval(() => {
      bgIndexRef.current = (bgIndexRef.current + 3) % BACKGROUND_SEEDS.length;
      const base = BACKGROUND_SEEDS[bgIndexRef.current];
      onAddPackets([{ ...base, length: base.length + (bgIndexRef.current % 3) * 2 }]);
    }, 1500);
    return () => window.clearInterval(timer);
  }, [capturing, onAddPackets]);

  useEffect(() => {
    if (!stickRef.current) return;
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [packets.length]);

  const visible = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return packets;
    return packets.filter((p) =>
      `${p.protocol} ${p.src} ${p.dst} ${p.info}`.toLowerCase().includes(q),
    );
  }, [packets, filter]);

  const selectedPacket = selected != null ? packets.find((p) => p.no === selected) ?? null : null;

  return (
    <div className="mon">
      <div className="mon-toolbar">
        <div className="mon-status">
          {capturing ? (
            <span className="capture-state is-live">
              <span className="pulse-dot" />
              Live capture
            </span>
          ) : (
            <span className="capture-state">Paused</span>
          )}
          <span className="iface-chip">eth0</span>
        </div>
        <label className="mon-filter">
          <Search size={14} strokeWidth={2} />
          <span className="sr-only">Filter packets</span>
          <input
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter protocol, address or info"
            spellCheck={false}
            autoComplete="off"
          />
          {filter ? (
            <button
              type="button"
              className="icon-btn icon-btn--tiny"
              aria-label="Clear filter"
              onClick={() => setFilter('')}
            >
              <X size={13} />
            </button>
          ) : null}
        </label>
        <div className="mon-actions">
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => setCapturing((v) => !v)}
            aria-pressed={capturing}
          >
            {capturing ? <Pause size={14} strokeWidth={2} /> : <Play size={14} strokeWidth={2} />}
            <span>{capturing ? 'Pause' : 'Capture'}</span>
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label="Clear captured packets"
            title="Clear packets"
            onClick={() => {
              onClear();
              setSelected(null);
              stickRef.current = true;
            }}
          >
            <Trash2 size={15} strokeWidth={2} />
          </button>
        </div>
      </div>

      <div className="mon-stats">
        <span>
          <strong>{packets.length}</strong> captured
        </span>
        <span>
          <strong>{visible.length}</strong> shown
        </span>
        <span className="mon-stats-note">Simulated traffic on eth0</span>
      </div>

      <div
        className="mon-scroll"
        ref={scrollRef}
        onScroll={() => {
          const el = scrollRef.current;
          if (!el) return;
          stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        }}
      >
        <div className="pkt-head" aria-hidden="true">
          <span>No.</span>
          <span>Time</span>
          <span>Source</span>
          <span>Destination</span>
          <span>Protocol</span>
          <span>Length</span>
          <span>Info</span>
        </div>
        {visible.length === 0 ? (
          <div className="mon-empty">
            <p>{packets.length === 0 ? 'No packets captured yet.' : 'No packets match this filter.'}</p>
            <span>
              {packets.length === 0
                ? 'Resume capture, or run nmap, curl or gobuster in Terminal.'
                : 'Try a protocol such as TCP or HTTP, or an address such as 10.10.14.23.'}
            </span>
          </div>
        ) : (
          visible.map((p) => (
            <button
              key={p.no}
              type="button"
              className={`pkt-row ${selected === p.no ? 'is-selected' : ''} proto-row--${p.protocol.toLowerCase()}`}
              onClick={() => {
                setSelected(p.no);
                stickRef.current = false;
              }}
              aria-label={`Packet ${p.no}, ${p.protocol}, ${p.src} to ${p.dst}, ${p.info}`}
            >
              <span className="pkt-no">{p.no}</span>
              <span className="pkt-time">{p.time.toFixed(3)}</span>
              <span className="pkt-addr">{p.src}</span>
              <span className="pkt-addr">{p.dst}</span>
              <span>
                <span className={`proto proto--${p.protocol.toLowerCase()}`}>{p.protocol}</span>
              </span>
              <span className="pkt-len">{p.length}</span>
              <span className="pkt-info">{p.info}</span>
            </button>
          ))
        )}
      </div>

      <div className="pkt-detail">
        {selectedPacket ? (
          <>
            <div className="pkt-detail-head">
              <span className={`proto proto--${selectedPacket.protocol.toLowerCase()}`}>
                {selectedPacket.protocol}
              </span>
              <span>
                Frame {selectedPacket.no} · {selectedPacket.length} bytes · t ={' '}
                {selectedPacket.time.toFixed(3)} s
              </span>
              <button
                type="button"
                className="icon-btn icon-btn--tiny pkt-detail-close"
                aria-label="Close packet details"
                onClick={() => setSelected(null)}
              >
                <X size={13} />
              </button>
            </div>
            <div className="pkt-layers">
              <div className="pkt-layer">
                <span>Ethernet II</span>
                <code>08:00:27:4e:66:a1 → 52:54:00:12:35:02 · type IPv4 (0x0800)</code>
              </div>
              <div className="pkt-layer">
                <span>Internet Protocol v4</span>
                <code>
                  {selectedPacket.src} → {selectedPacket.dst} · TTL 64 · proto{' '}
                  {selectedPacket.protocol === 'TCP' || selectedPacket.protocol === 'HTTP' || selectedPacket.protocol === 'SSH'
                    ? 'TCP (6)'
                    : selectedPacket.protocol === 'UDP' || selectedPacket.protocol === 'DNS'
                      ? 'UDP (17)'
                      : selectedPacket.protocol === 'ICMP'
                        ? 'ICMP (1)'
                        : 'ARP (0x0806)'}
                </code>
              </div>
              <div className="pkt-layer">
                <span>Payload</span>
                <code>{selectedPacket.info}</code>
              </div>
            </div>
          </>
        ) : (
          <div className="pkt-detail-empty">
            Select a packet to inspect its layers. Terminal tools add their own packets here.
          </div>
        )}
      </div>
    </div>
  );
}
