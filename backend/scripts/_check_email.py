import asyncmy, asyncio

async def main():
    conn = await asyncmy.connect(host='localhost', port=3306, user='root', password='', db='mitra_db')
    async with conn.cursor() as cur:
        await cur.execute("SELECT email FROM users WHERE email = %s", ("demokopi@mitra.id",))
        row = await cur.fetchone()
        print("Found demokopi@mitra.id:", row)

        await cur.execute("SELECT email FROM users WHERE email = %s", ("demo@mitra.id",))
        row2 = await cur.fetchone()
        print("Found demo@mitra.id:", row2)
    conn.close()

asyncio.run(main())
