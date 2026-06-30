import React, { useState, useMemo } from "react";

// African Stories — monetization model
// Models the prepaid-wallet payment architecture and the creator/platform split,
// then tests viability against monthly fixed costs.
// All fee logic uses current Paystack Nigeria rules (verify before relying on it).

const VAT = 1.075; // 7.5% VAT applied on processing fees

const naira = (n) =>
  "\u20A6" + Math.round(n).toLocaleString("en-NG");
const pct = (n) => (n * 100).toFixed(1) + "%";

function localCardFeePct(topup) {
  // local card: 1.5% + N100, N100 waived below N2,500, fee capped at N2,000
  const raw =
    topup <= 2500 ? 0.015 * topup : Math.min(0.015 * topup + 100, 2000);
  return (raw * VAT) / topup;
}
function intlCardFeePct(topup) {
  // international card: 3.9% + N100, no waiver, no cap
  return ((0.039 * topup + 100) * VAT) / topup;
}

const presets = [
  { name: "Launch", readers: 1000, chapters: 15, price: 150 },
  { name: "Traction", readers: 10000, chapters: 20, price: 150 },
  { name: "Scale", readers: 50000, chapters: 25, price: 200 },
];

export default function App() {
  const [readers, setReaders] = useState(1000);
  const [chapters, setChapters] = useState(15);
  const [price, setPrice] = useState(150);
  const [topup, setTopup] = useState(2000);
  const [localShare, setLocalShare] = useState(30);
  const [intlShare, setIntlShare] = useState(10);
  const [transferFee, setTransferFee] = useState(1.0); // assumption, editable
  const [creatorShare, setCreatorShare] = useState(60);
  const [basis, setBasis] = useState("gross"); // 'gross' or 'net'
  const [fixed, setFixed] = useState(1500000);

  const transferShare = Math.max(0, 100 - localShare - intlShare);

  const m = useMemo(() => {
    const arpu = chapters * price;
    const gross = readers * arpu;

    const fLocal = localCardFeePct(topup);
    const fIntl = intlCardFeePct(topup);
    const fTrans = (transferFee / 100) * VAT;

    const blendedFee =
      fLocal * (localShare / 100) +
      fIntl * (intlShare / 100) +
      fTrans * (transferShare / 100);

    const fees = gross * blendedFee;
    const netAfterFees = gross - fees;

    const splitBase = basis === "gross" ? gross : netAfterFees;
    const creator = splitBase * (creatorShare / 100);
    const platform =
      basis === "gross" ? gross - creator - fees : netAfterFees - creator;

    const surplus = platform - fixed;

    return {
      arpu,
      gross,
      fLocal,
      fIntl,
      blendedFee,
      fees,
      creator,
      platform,
      surplus,
      creatorOfGross: creator / gross,
      platformOfGross: platform / gross,
      feesOfGross: fees / gross,
    };
  }, [
    readers, chapters, price, topup, localShare, intlShare,
    transferFee, transferShare, creatorShare, basis, fixed,
  ]);

  const Field = ({ label, value, onChange, min, max, step = 1, suffix }) => (
    <div className="mb-4">
      <div className="flex justify-between items-baseline mb-1">
        <label className="text-sm text-zinc-300">{label}</label>
        <span className="text-amber-200 text-sm tabular-nums">
          {suffix === "naira" ? naira(value) : value + (suffix || "")}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-amber-400"
      />
    </div>
  );

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 p-5 sm:p-8"
         style={{ fontFamily: "ui-sans-serif, system-ui, sans-serif" }}>
      <div className="max-w-5xl mx-auto">
        <header className="mb-6 border-b border-zinc-800 pb-4">
          <p className="text-amber-400 text-xs tracking-[0.25em] uppercase mb-1">
            African Stories
          </p>
          <h1 className="text-2xl sm:text-3xl font-semibold"
              style={{ fontFamily: "Georgia, serif" }}>
            Monetization model
          </h1>
          <p className="text-zinc-400 text-sm mt-1">
            Prepaid-wallet fees, the creator split, and whether the platform clears its costs.
          </p>
        </header>

        <div className="flex gap-2 mb-6 flex-wrap">
          {presets.map((p) => (
            <button
              key={p.name}
              onClick={() => {
                setReaders(p.readers);
                setChapters(p.chapters);
                setPrice(p.price);
              }}
              className="px-3 py-1.5 text-sm rounded-full border border-zinc-700 hover:border-amber-400 hover:text-amber-200 transition"
            >
              {p.name}
            </button>
          ))}
        </div>

        <div className="grid md:grid-cols-2 gap-6">
          {/* Inputs */}
          <div className="bg-zinc-900/60 rounded-xl p-5 border border-zinc-800">
            <h2 className="text-xs uppercase tracking-wider text-zinc-500 mb-4">
              Demand
            </h2>
            <Field label="Paying readers / month" value={readers}
              onChange={setReaders} min={100} max={100000} step={100} />
            <Field label="Chapters bought / reader / month" value={chapters}
              onChange={setChapters} min={1} max={60} />
            <Field label="Price per chapter" value={price}
              onChange={setPrice} min={50} max={500} step={10} suffix="naira" />

            <h2 className="text-xs uppercase tracking-wider text-zinc-500 mb-4 mt-6">
              Payments
            </h2>
            <Field label="Wallet top-up size (fee basis)" value={topup}
              onChange={setTopup} min={500} max={20000} step={500} suffix="naira" />
            <Field label="Share on local cards" value={localShare}
              onChange={setLocalShare} min={0} max={100} suffix="%" />
            <Field label="Share on international cards (diaspora)" value={intlShare}
              onChange={setIntlShare} min={0} max={100} suffix="%" />
            <div className="text-xs text-zinc-500 -mt-2 mb-3">
              Bank transfer (remainder): <span className="text-zinc-300">{transferShare}%</span>
            </div>
            <Field label="Bank-transfer fee (assumption — verify)" value={transferFee}
              onChange={setTransferFee} min={0} max={3} step={0.1} suffix="%" />

            <h2 className="text-xs uppercase tracking-wider text-zinc-500 mb-4 mt-6">
              Split & costs
            </h2>
            <Field label="Creator share" value={creatorShare}
              onChange={setCreatorShare} min={50} max={90} suffix="%" />
            <div className="mb-4">
              <label className="text-sm text-zinc-300 block mb-2">Split applied to</label>
              <div className="flex gap-2">
                {[
                  { k: "gross", l: "Gross (platform absorbs fees)" },
                  { k: "net", l: "Net of fees (fees shared)" },
                ].map((o) => (
                  <button key={o.k} onClick={() => setBasis(o.k)}
                    className={`flex-1 text-xs px-2 py-2 rounded-lg border transition ${
                      basis === o.k
                        ? "border-amber-400 bg-amber-400/10 text-amber-200"
                        : "border-zinc-700 text-zinc-400"
                    }`}>
                    {o.l}
                  </button>
                ))}
              </div>
            </div>
            <Field label="Platform fixed costs / month" value={fixed}
              onChange={setFixed} min={0} max={20000000} step={100000} suffix="naira" />
          </div>

          {/* Outputs */}
          <div className="space-y-4">
            <div className="bg-zinc-900/60 rounded-xl p-5 border border-zinc-800">
              <div className="flex justify-between items-baseline mb-3">
                <span className="text-zinc-400 text-sm">ARPU (per paying reader)</span>
                <span className="tabular-nums">{naira(m.arpu)}/mo</span>
              </div>
              <div className="flex justify-between items-baseline mb-1">
                <span className="text-zinc-300">Gross revenue</span>
                <span className="text-xl font-semibold tabular-nums">{naira(m.gross)}</span>
              </div>
              <div className="text-xs text-zinc-500">per month</div>
            </div>

            {/* Split bar */}
            <div className="bg-zinc-900/60 rounded-xl p-5 border border-zinc-800">
              <div className="flex h-3 rounded-full overflow-hidden mb-3">
                <div style={{ width: pct(m.creatorOfGross) }} className="bg-amber-400" />
                <div style={{ width: pct(m.feesOfGross) }} className="bg-zinc-600" />
                <div style={{ width: pct(m.platformOfGross) }} className="bg-orange-700" />
              </div>
              <Row label="Creators" value={m.creator} sub={pct(m.creatorOfGross)} dot="bg-amber-400" />
              <Row label="Payment processing" value={m.fees} sub={pct(m.feesOfGross) + " blended"} dot="bg-zinc-600" />
              <Row label="Platform (gross margin)" value={m.platform} sub={pct(m.platformOfGross)} dot="bg-orange-700" />
            </div>

            {/* Viability */}
            <div className={`rounded-xl p-5 border ${
              m.surplus >= 0
                ? "bg-emerald-950/40 border-emerald-800"
                : "bg-red-950/40 border-red-900"
            }`}>
              <div className="flex justify-between items-baseline">
                <span className="text-sm text-zinc-300">
                  Platform margin minus fixed costs
                </span>
                <span className={`text-xl font-semibold tabular-nums ${
                  m.surplus >= 0 ? "text-emerald-300" : "text-red-300"
                }`}>
                  {m.surplus >= 0 ? "+" : "\u2212"}{naira(Math.abs(m.surplus))}
                </span>
              </div>
              <p className="text-xs mt-2 text-zinc-400">
                {m.surplus >= 0
                  ? "Covers costs at this volume. Headroom funds growth, CAC, and reserve."
                  : "Loss-making at this volume. Needs more paying readers, higher ARPU, or lower costs — not a different split."}
              </p>
            </div>

            <div className="text-xs text-zinc-500 leading-relaxed bg-zinc-900/40 rounded-lg p-4 border border-zinc-800">
              Fee basis (per top-up of {naira(topup)}): local card{" "}
              <span className="text-zinc-300">{pct(m.fLocal)}</span>, international card{" "}
              <span className="text-zinc-300">{pct(m.fIntl)}</span>, transfer{" "}
              <span className="text-zinc-300">{transferFee}%</span> — all incl. 7.5% VAT.
              Creator payouts assumed batched monthly (transfer + ₦50 stamp-duty cost is negligible when batched).
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Row({ label, value, sub, dot }) {
  return (
    <div className="flex justify-between items-center py-1.5">
      <div className="flex items-center gap-2">
        <span className={`w-2.5 h-2.5 rounded-sm ${dot}`} />
        <span className="text-sm text-zinc-300">{label}</span>
      </div>
      <div className="text-right">
        <span className="tabular-nums">{value.toLocaleString ? "\u20A6" + Math.round(value).toLocaleString("en-NG") : value}</span>
        <span className="text-xs text-zinc-500 ml-2">{sub}</span>
      </div>
    </div>
  );
}
