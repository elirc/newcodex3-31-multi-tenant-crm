const deals = [
  { title: "Northwind rollout", stage: "Qualified", amount: "$84,000", owner: "Ada" },
  { title: "Contoso expansion", stage: "Proposal", amount: "$31,000", owner: "Grace" },
  { title: "Fabrikam pilot", stage: "Lead", amount: "$12,500", owner: "Lin" }
];

export default function App() {
  return (
    <main>
      <header>
        <div>
          <p>Tenant: acme</p>
          <h1>Multi-Tenant CRM</h1>
        </div>
        <strong>Scoped query guard active</strong>
      </header>
      <section className="pipeline">
        {["Lead", "Qualified", "Proposal", "Won"].map((stage) => (
          <article key={stage}>
            <h2>{stage}</h2>
            {deals.filter((deal) => deal.stage === stage).map((deal) => (
              <div className="card" key={deal.title}>
                <strong>{deal.title}</strong>
                <span>{deal.amount} · {deal.owner}</span>
              </div>
            ))}
          </article>
        ))}
      </section>
    </main>
  );
}
