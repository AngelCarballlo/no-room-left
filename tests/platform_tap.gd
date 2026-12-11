extends SceneTree

var game
var failures:=0
func _initialize() -> void:
	exercise.call_deferred()

func expect(ok: bool, why: String) -> void:
	if not ok:
		failures+=1
		printerr("FAIL: ",why)

func touch(at: Vector2, down: bool, cancel_ := false) -> void:
	var event:=InputEventScreenTouch.new()
	event.index=12
	event.position=at
	event.pressed=down
	event.canceled=cancel_
	game._hit(event)

func exercise() -> void:
	root.size=Vector2i(390,844)
	game=load("res://main.tscn").instantiate()
	root.add_child(game)
	await process_frame
	game.testing=true
	game._choose_shift(0)
	if not game.carriage.has_method("gate_point"):
		expect(false,"one can interact with the real open platform, not only the footer")
		quit(1)
		return
	game.reduced=true
	var side:=signf(game.carriage.spot(game.route.allowed_doors(game.route.stop)[0]).x)
	var at: Vector2=game.carriage.gate_point(side)
	var before:Dictionary=game.route.snapshot()
	expect(game.route.phase()=="unload","fresh first service has someone to unload")
	touch(at,true)
	expect(game.route.snapshot()==before,"touch-down alone is nonmutating")
	touch(at,false,true)
	expect(game.route.snapshot()==before,"canceled gate gesture does not progress the trip")
	touch(at,true)
	touch(at,false)
	expect(game.route.phase()=="load" and game.route.delivered==1,"one tap on the visible correct door unloads a passenger")
	var boarding:Dictionary=game.route.snapshot()
	touch(at,true)
	touch(at,false)
	expect(game.route.snapshot()==boarding,"while passengers are waiting, the door cannot skip boarding")
	game.queue_free()
	await process_frame
	if failures==0:
		print("PASS: physical platform tap is visible, cancelable, and cannot skip a phase")
	quit(0 if failures==0 else 1)
