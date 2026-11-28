/** The teaching content of the reference card, English. */
export const enReference = {
  basics: {
    title: "Start here",
    body: [
      "An electricity meter on site counts consumption. It has no network of its own: a TTR20 adapter beside it translates network requests onto the meter's serial line and back.",
      "A gateway program asks the meter for its current time on a schedule, and the meter answers. That exchange is everything this console shows.",
      "Why the time? The meter stamps every half-hourly record with its own clock. If that clock drifts, the whole archive shifts with it, which is why clock skew is the headline figure here.",
    ],
  },
  exchange: {
    title: "How an exchange works",
    body: [
      "The line is master and slave. The gateway always speaks first and waits; the device answers only when addressed.",
      "One request, one answer, so log rows come in pairs: a transmit followed by a receive.",
    ],
    lanes: [
      { label: "TX", meaning: "The gateway asks: a frame went out" },
      { label: "RX", meaning: "The device answered: a frame came back" },
      { label: "ERR", meaning: "No answer, or a damaged one" },
      { label: "SYS", meaning: "A state change reported by the gateway itself" },
    ],
  },
  frame: {
    title: "Frame format",
    body: [
      "A frame is one complete message: housekeeping bytes around the useful data. Start, length and end bytes let the receiver find where a message begins and ends.",
    ],
    walkthroughHint: "A read-time request in sum mode: 68 03 68 00 01 01 02 16",
    columns: { byte: "Byte", name: "Field", meaning: "Meaning" },
    rows: [
      { byte: "68", name: "Start", meaning: "The frame begins; anything earlier is noise." },
      { byte: "03", name: "Length", meaning: "Bytes in CONTROL + ADDRESS + DATA." },
      { byte: "68", name: "Start repeat", meaning: "Marks a variable-length frame." },
      { byte: "00", name: "CONTROL", meaning: "0x00 is a request; an answer sets bit 0x80." },
      { byte: "01", name: "ADDRESS", meaning: "Device address on a shared line." },
      { byte: "01", name: "DATA", meaning: "First byte is the command id: 0x01 reads the time." },
      { byte: "02", name: "Checksum", meaning: "Computed over CONTROL, ADDRESS and DATA." },
      { byte: "16", name: "End", meaning: "The frame ends." },
    ],
  },
  checksums: {
    title: "Checksums",
    body: [
      "Interference flips bits, and a damaged frame looks ordinary. The sender writes a check number in; the receiver recomputes it and discards the frame on a mismatch.",
    ],
    modes: [
      { name: "sum", body: "Addition of every byte modulo 256. One byte; misses swapped bytes." },
      {
        name: "crc16",
        body: "CRC-16/Modbus: polynomial 0xA001, initial 0xFFFF, sent low byte first. Two bytes; catches far more damage.",
      },
    ],
    calculatorHint: "Type payload bytes: both checksums update as you type.",
    calculatorInput: "CONTROL + ADDRESS + DATA",
  },
  commands: {
    title: "Commands",
    body: [
      "The command id is the first DATA byte. An answer carries the same id; only bit 0x80 of CONTROL tells them apart.",
    ],
    columns: {
      id: "ID",
      name: "Name",
      purpose: "Purpose",
      request: "Request",
      response: "Response",
    },
  },
  stream: {
    title: "Streams and resynchronisation",
    body: [
      "A line carries bytes, not messages: one frame may arrive in two pieces and two frames in one. The receiver accumulates bytes, extracts frames, and on garbage looks for the next start byte.",
    ],
  },
  zone: {
    title: "The time-zone trap",
    body: [
      "The timestamp travels as plain text with no zone. If the device writes local time and the reader assumes UTC, every reading is off by the zone difference and a healthy clock looks skewed.",
    ],
  },
  glossary: {
    title: "Glossary",
    terms: [
      { term: "Poll", definition: "The gateway addressing the device on a schedule." },
      { term: "Cycle", definition: "One full exchange; retries belong to the same cycle." },
      {
        term: "Round trip",
        definition: "Request sent to answer received; half of it corrects the skew.",
      },
      {
        term: "Clock skew",
        definition: "Device time minus reference. Plus runs fast, minus runs slow.",
      },
      { term: "Drift", definition: "How fast the skew grows, quoted per day." },
      { term: "Availability", definition: "Share of successful polls in the recent window." },
      { term: "Hysteresis", definition: "Different thresholds for entering and leaving a state." },
      {
        term: "Aligned schedule",
        definition: "Polls on calendar boundaries, e.g. second :05 of every minute.",
      },
    ],
  },
};
