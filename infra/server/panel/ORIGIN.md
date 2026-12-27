# Origin

The measures of the server and of the processes (`metrics.ts`), the shared stream (`hub.ts`), the charts
(`client/charts.ts`), and the look of the screen come from the Monitoring tab of
`apps/service-management` in the jumentix repository, commit `1cd758be`, by the same owner.

They were rewritten in TypeScript and reduced to what this server needs. What changed on purpose is in
decision 0061: a session before anything, one origin, one reading for every open page, and restarts that
cut no connection.

MIT License. Copyright (c) 2024 Eduardo Almeida.

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
associated documentation files (the "Software"), to deal in the Software without restriction, including
without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the
following conditions: the above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software. The Software is provided "as is", without warranty of any
kind.
