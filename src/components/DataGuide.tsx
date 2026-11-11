export default function DataGuide() {
  return (
    <div className="guide-stack">
      <section className="panel">
        <h2>From scale to report</h2>
        <p>
          The device detects completed stable loads. This app reads saved
          events—not a continuous weight stream.
        </p>
        <ol className="data-pipeline">
          <li>
            <strong>1. Stable load</strong>
            <span>NodeMCU-32S + HX711 identifies a stable reading.</span>
          </li>
          <li>
            <strong>2. Wi-Fi upload</strong>
            <span>The device queues an event ID, scale ID and pounds.</span>
          </li>
          <li>
            <strong>3. Supabase receipt</strong>
            <span>The server adds receipt time and Eastern business date.</span>
          </li>
          <li>
            <strong>4. Staff reporting</strong>
            <span>
              Authenticated staff review totals, trends and audit history.
            </span>
          </li>
        </ol>
        <p className="subtle-note">
          Offline queues can delay receipt. A recent receipt does not prove the
          device is online now. The supplied firmware queue is RAM-only; power
          loss can lose pending events.
        </p>
      </section>
      <section className="panel">
        <h2>Metric definitions</h2>
        <div className="table-scroll">
          <table className="report-table">
            <thead>
              <tr>
                <th>Metric</th>
                <th>Definition and interpretation</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Total weight / loads</td>
                <td>
                  Sum of pounds / count of non-void events in the selected
                  business dates and scales. One load is not one unique donor.
                </td>
              </tr>
              <tr>
                <td>Mean / median</td>
                <td>
                  Mean is total pounds divided by loads. Median is the middle
                  sorted weight (mean of the middle pair for even counts).
                  Neither is defined without loads.
                </td>
              </tr>
              <tr>
                <td>Period comparison</td>
                <td>
                  The immediately preceding interval with the same inclusive
                  number of calendar days. Change = current − previous; percent
                  = change ÷ previous × 100. No percent when previous is zero.
                  Today is incomplete; schedules and weekday mix may differ.
                </td>
              </tr>
              <tr>
                <td>Volume trend</td>
                <td>
                  Non-void totals by business date; weeks start Monday. Edge
                  buckets cover only selected dates. Zero means no recorded
                  events, not verified inactivity.
                </td>
              </tr>
              <tr>
                <td>Weight distribution</td>
                <td>
                  Counts in six equal-width weight bands. The final band
                  includes its upper limit. Bins adapt to the selected sample;
                  do not compare differently binned shapes directly.
                </td>
              </tr>
              <tr>
                <td>Scale share</td>
                <td>
                  Scale weight divided by selected total weight. Not efficiency
                  or uptime. Days with records are not known operating days.
                </td>
              </tr>
              <tr>
                <td>Receipt activity</td>
                <td>
                  Non-void receipts grouped by weekday and hour in
                  America/New_York. Repeated fall-back hours combine. This is
                  upload activity, not donor traffic or weighing time.
                </td>
              </tr>
              <tr>
                <td>Void reconciliation</td>
                <td>
                  All-status pounds minus currently voided pounds equals
                  reported pounds. Void rate = voided records ÷ all records.
                  Cohort uses original business date, not the date a void action
                  occurred; this is not a sensor-error rate.
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
      <section className="panel">
        <h2>What these records cannot establish</h2>
        <p>
          No live occupancy, unique donors, material mix, final reuse, diversion
          percentage or carbon savings. Those require additional measurements
          and a defined measurement boundary. Unusually large loads stay in
          reports unless a staff member explicitly voids them with a reason.
        </p>
        <p>
          Weights are calibrated pounds. No fixed container weight is subtracted
          by this app. Staff accounts belong to this independent Supabase
          project. The supplied publishable-key upload does not authenticate
          individual hardware; registered scale IDs alone are not proof of
          device identity.
        </p>
      </section>
      <section className="panel">
        <h2>Research behind this dashboard</h2>
        <ul className="source-list">
          <li>
            <a href="https://www.itl.nist.gov/div898/handbook/eda/section3/eda351.htm">
              NIST: measures of location
            </a>{" "}
            — interpret mean and median together.
          </li>
          <li>
            <a href="https://www.itl.nist.gov/div898/handbook/eda/section3/histogra.htm">
              NIST: histograms
            </a>{" "}
            — show weight distribution, not just a single average.
          </li>
          <li>
            <a href="https://analysisfunction.civilservice.gov.uk/policy-store/data-visualisation-charts/">
              Government Analysis Function: charts
            </a>{" "}
            — units, clear chart types and accessible supporting tables.
          </li>
          <li>
            <a href="https://www.gov.uk/government/publications/the-government-data-quality-framework/the-government-data-quality-framework">
              Government Data Quality Framework
            </a>{" "}
            — distinguish timeliness, completeness and accuracy.
          </li>
          <li>
            <a href="https://www.epa.gov/waste-reduction-model/frequent-questions-about-waste-reduction-model">
              EPA: WARM requirements
            </a>{" "}
            — material types and management scenarios are needed for
            environmental estimates.
          </li>
        </ul>
        <p className="subtle-note">
          These sources inform the design; they do not certify this scale or
          establish a reuse-store performance benchmark.
        </p>
      </section>
    </div>
  );
}
