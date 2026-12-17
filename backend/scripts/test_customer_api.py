import urllib.request
import json

def test():
    # 1. Register customer
    url = "http://localhost:8000/api/v1/store/kopi-kono/customer/register"
    data = json.dumps({
        "name": "Budi Santoso",
        "phone": "081298765432",
        "password": "rahasia123",
        "email": "budi@example.com"
    }).encode("utf-8")
    req = urllib.request.Request(url, data=data, headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req) as resp:
            print("Register status:", resp.status)
            res_data = json.loads(resp.read().decode("utf-8"))
            print("Register response:", res_data["status"], res_data["customer"]["name"], "points:", res_data["customer"]["points"])
            token = res_data["token"]
            cust_id = res_data["customer"]["id"]
    except urllib.error.HTTPError as e:
        print("Register HTTPError:", e.code, e.read().decode("utf-8"))
        cust_id = None

    # 2. Login with correct password
    url_login = "http://localhost:8000/api/v1/store/kopi-kono/customer/login"
    data_login = json.dumps({
        "phone": "081298765432",
        "password": "rahasia123"
    }).encode("utf-8")
    req_login = urllib.request.Request(url_login, data=data_login, headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req_login) as resp:
            print("Login status:", resp.status)
            res_data = json.loads(resp.read().decode("utf-8"))
            print("Login response:", res_data["status"], "Welcome:", res_data["customer"]["name"])
    except urllib.error.HTTPError as e:
        print("Login HTTPError:", e.code, e.read().decode("utf-8"))

    # 3. Login with wrong password
    data_wrong = json.dumps({
        "phone": "081298765432",
        "password": "passwordsalah"
    }).encode("utf-8")
    req_wrong = urllib.request.Request(url_login, data=data_wrong, headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req_wrong) as resp:
            print("Wrong pass status:", resp.status)
    except urllib.error.HTTPError as e:
        print("Expected wrong password error (400):", e.code, e.read().decode("utf-8"))

    # 4. Get customer orders
    url_orders = "http://localhost:8000/api/v1/store/kopi-kono/customer/orders?phone=081298765432"
    req_orders = urllib.request.Request(url_orders)
    try:
        with urllib.request.urlopen(req_orders) as resp:
            print("Orders status:", resp.status)
            res_orders = json.loads(resp.read().decode("utf-8"))
            print("Orders response: total =", res_orders["total"], "active =", len(res_orders["active_orders"]), "past =", len(res_orders["past_orders"]))
    except urllib.error.HTTPError as e:
        print("Orders HTTPError:", e.code, e.read().decode("utf-8"))

if __name__ == "__main__":
    test()
