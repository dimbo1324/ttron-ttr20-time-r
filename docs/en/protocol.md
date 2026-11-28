# Protocol

**English** · [Русский](../protocol.md)

The wire format, and the package that implements it.

`internal/protocol` is intentionally independent of TCP, gRPC, Docker, config,
logging and the emulator and gateway service packages. It uses the Go standard
library only, and the architecture check keeps it that way.

## Package Layout

```text
internal/protocol/
  checksum/   checksum modes, sum8, CRC16, compute/verify helpers
  frame/      frame model, encoder, decoder, typed errors, stream parser
  command/    command IDs and read-time request/response payloads
  codec/      high-level read-time frame helpers
```

## Frame Format

The active wire format is a simplified FT1.2-like variable-length frame:

```text
0x68 | LEN | 0x68 | CONTROL | ADDRESS | DATA... | CHECKSUM | 0x16
```

Byte semantics:

- `0x68`: start byte;
- `LEN`: length of `CONTROL + ADDRESS + DATA`;
- repeated `0x68`: variable-length frame marker;
- `CONTROL`: one protocol control byte;
- `ADDRESS`: one adapter/device address byte;
- `DATA`: zero or more command payload bytes;
- `CHECKSUM`: one `sum` byte or two `crc16` bytes;
- `0x16`: end byte.

The current Go client sends request control `0x00` and the emulator returns
responses with bit `0x80` set on the request control byte.

## Checksum Modes

`sum`:

- one byte;
- additive checksum modulo 256;
- computed over `CONTROL + ADDRESS + DATA`.

`crc16`:

- two bytes;
- CRC-16/Modbus algorithm, polynomial `0xA001`, initial value `0xFFFF`;
- little-endian on the wire;
- computed over `CONTROL + ADDRESS + DATA`.

Decoding is mode-aware because checksum length changes the expected frame size.

## Commands

Commands are registered in a small registry (`command.DefaultRegistry`) that
maps IDs to names and descriptions. Two commands are modeled as first-class:

```text
0x01  read-time
0x02  read-identity
```

Unknown command IDs are answered by the emulator with a generic ACK frame.

## Read-Time Command

Command ID:

```text
0x01
```

Read-time request payload:

```text
DATA = 0x01
```

Example request in `sum` mode:

```text
68 03 68 00 01 01 02 16
```

Read-time response payload:

```text
DATA = 0x01 + ASCII("YYYY-MM-DD HH:MM:SS")
```

Timestamp layout:

```text
2006-01-02 15:04:05
```

The command package validates command IDs, timestamp length, and timestamp
format.

### Timestamp Zone

The wire timestamp is a naive local wall clock: it carries no zone or offset.
Encoding and decoding must therefore agree on which zone that wall clock
belongs to, or every reading is offset by the difference between them.

`BuildReadTimeResponse` renders whatever zone the supplied `time.Time` carries.
`ParseReadTimeResponseIn` interprets the timestamp in an explicit location, and
`ParseReadTimeResponse` defaults to `time.Local`. The codec carries the same
choice in `Codec.Location` (also `time.Local` by default, overridable with
`WithLocation`), and uses it for both directions so a round trip is symmetric.

This matters for clock skew monitoring: reading a device timestamp as UTC while
the device rendered local wall-clock time produces a false skew exactly equal to
the zone offset.

## Read-Identity Command

Command ID:

```text
0x02
```

Read-identity request payload:

```text
DATA = 0x02
```

Read-identity response payload:

```text
DATA = 0x02 + ASCII("MODEL|SERIAL|FIRMWARE")
```

The three fields are separated by `|`, must all be non-empty, and the body is
capped at 96 bytes. The gateway probes this command once per connection and
remembers a device that does not support it, so an unsupported device costs one
request per connection and never fails a poll.

## Streaming Parser

TCP is a byte stream, so the frame package includes a `StreamParser`.

The parser:

- accepts arbitrary byte chunks;
- retains partial frames between pushes;
- emits complete decoded frames;
- handles fragmented frames;
- handles multiple frames in one chunk;
- discards noise before the start byte;
- reports protocol errors and resynchronizes where possible;
- protects against unbounded buffer growth with a max frame size.

Client and emulator runtime code now use this parser instead of assuming one
network read equals one complete frame.

## Error Handling

The frame and command packages expose sentinel errors that work with
`errors.Is`, including:

- invalid checksum mode;
- frame too short;
- invalid start byte;
- invalid repeated start byte;
- invalid length;
- invalid checksum;
- invalid end byte;
- frame too large;
- empty command payload;
- unexpected command;
- invalid read-time payload;
- invalid timestamp.

Runtime code logs protocol errors without panicking.

## Known Simplifications

This is a simulation/learning protocol core, not a certified industrial
implementation. The current frame format is FT1.2-like and intentionally narrow:

- only the read-time and read-identity commands are modeled as first-class
  commands;
- real TTR20/FT1.2 device behavior may require additional frame variants,
  address handling, control semantics, timing rules, and certification work;
- serial transport, security, and expanded command coverage remain future work.
  gRPC, gateway polling, Docker, CI, and observability are implemented
  around this protocol core without changing its package boundaries.

The original task document and retained protocol PDF live under `task/` and
`docs/files/`.
